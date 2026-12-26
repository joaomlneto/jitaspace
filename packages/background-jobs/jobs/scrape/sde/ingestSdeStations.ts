import type { Prisma } from "../../../db";
import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import {
  enString,
  fillReferences,
  ingestSdeTable,
  loadSdeFiles,
  moonNames,
  planetNames,
  requiredBoolean,
  requiredNumber,
  solarSystemNames,
} from "../../../helpers";
import { toStationRow } from "../../../helpers/sdeRows";

export interface IngestSdeStationsEventPayload {
  data: Record<string, never>;
}

export const ingestSdeStations = defineJob<
  IngestSdeStationsEventPayload["data"]
>({
  id: "ingest-sde-stations",
  fills: "Station",
  name: "Ingest SDE Stations",
  description:
    "Download the SDE and ingest npcStations.yaml into the Station table. The name is derived from the orbited celestial + owner corp + operation; Owner and race (its type's) are set too; maxDockableShipVolume/officeRentalCost were ESI-only and are left as they are.",
  trigger: { type: "event" },
  singleton: true,
  maxDurationSeconds: 1800,
  handler: async () => {
    const start = performance.now();
    const files = await loadSdeFiles([
      "mapSolarSystems.yaml",
      "mapPlanets.yaml",
      "mapMoons.yaml",
      "npcStations.yaml",
      "npcCorporations.yaml",
      "stationOperations.yaml",
    ]);

    // A station's orbitName is the moon or planet it orbits — or, rarely, the
    // system itself (e.g. Zarzakh, whose station orbits no planet/moon).
    const systemNames = solarSystemNames(files["mapSolarSystems.yaml"]);
    const planetNameById = planetNames(files["mapPlanets.yaml"], systemNames);
    const moonNameById = moonNames(files["mapMoons.yaml"], planetNameById);

    const corpName = new Map<number, string>();
    for (const [corporationId, corporation] of Object.entries(
      files["npcCorporations.yaml"],
    )) {
      corpName.set(
        Number(corporationId),
        enString((corporation as Record<string, unknown>).name) ?? "",
      );
    }
    const operationName = new Map<number, string>();
    for (const [operationId, operation] of Object.entries(
      files["stationOperations.yaml"],
    )) {
      operationName.set(
        Number(operationId),
        enString((operation as Record<string, unknown>).operationName) ?? "",
      );
    }

    // A station's race is read back from the Type table, so the types have to be
    // there before the rows are built.
    const typeIds = [
      ...new Set(
        Object.values(files["npcStations.yaml"]).map((record) =>
          requiredNumber((record as Record<string, unknown>).typeID),
        ),
      ),
    ];
    await fillReferences("Type", typeIds);
    const typeRaces = new Map(
      (
        await prisma.type.findMany({
          select: { typeId: true, raceId: true },
          where: { typeId: { in: typeIds } },
        })
      ).map((row) => [row.typeId, row.raceId]),
    );

    const stations = await ingestSdeTable({
      filename: "npcStations.yaml",
      records: files["npcStations.yaml"],
      idField: "stationId",
      delegate: prisma.station,
      // maxDockableShipVolume and officeRentalCost are not in the SDE. ESI was
      // their only source and no longer serves stations, so this job leaves
      // them alone: existing rows keep ESI's last value, new ones stay null.
      toRow: (record, id): Prisma.StationCreateManyInput => {
        const row = toStationRow(record, id, typeRaces);
        const orbitName =
          moonNameById.get(row.orbitId) ??
          planetNameById.get(row.orbitId) ??
          systemNames.get(row.solarSystemId) ??
          "";
        const corp = corpName.get(row.ownerId) ?? "";
        const operation = operationName.get(row.operationId) ?? "";
        const name = requiredBoolean(record.useOperationName)
          ? `${orbitName} - ${corp} ${operation}`
          : `${orbitName} - ${corp}`;
        return { ...row, name };
      },
    });
    return { stats: { stations }, elapsed: performance.now() - start };
  },
});
