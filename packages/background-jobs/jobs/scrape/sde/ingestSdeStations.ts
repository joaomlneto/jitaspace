import type { Prisma } from "../../../db";
import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import {
  enString,
  fillReferences,
  ingestSdeTable,
  loadSdeFiles,
  moonNames,
  optionalNumber,
  planetNames,
  requiredBoolean,
  requiredNumber,
  solarSystemNames,
  subRecord,
} from "../../../helpers";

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

    // A station's race is its station type's race, which is what ESI reported
    // (all 61 stations sampled on 2026-11-24). It is read back from the Type
    // table, so the types have to be there before the rows are built.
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
        const typeId = requiredNumber(record.typeID);
        const orbitId = requiredNumber(record.orbitID);
        const operationId = requiredNumber(record.operationID);
        const orbitName =
          moonNameById.get(orbitId) ??
          planetNameById.get(orbitId) ??
          systemNames.get(requiredNumber(record.solarSystemID)) ??
          "";
        const corp = corpName.get(requiredNumber(record.ownerID)) ?? "";
        const operation = operationName.get(operationId) ?? "";
        const name = requiredBoolean(record.useOperationName)
          ? `${orbitName} - ${corp} ${operation}`
          : `${orbitName} - ${corp}`;
        // In-system coordinates, flattened into three columns as
        // ingestSdeSolarSystems does with the galactic `position`.
        const position = subRecord(record.position);
        return {
          stationId: id,
          name,
          solarSystemId: optionalNumber(record.solarSystemID),
          typeId,
          ownerId: requiredNumber(record.ownerID),
          raceId: typeRaces.get(typeId) ?? null,
          reprocessingEfficiency: requiredNumber(record.reprocessingEfficiency),
          reprocessingStationsTake: requiredNumber(
            record.reprocessingStationsTake,
          ),
          reprocessingHangarFlag: optionalNumber(record.reprocessingHangarFlag),
          // The two ids the name above is derived from. `orbitId` cannot be a
          // foreign key: it is a moon (3,986), a planet (1,223) or, for
          // Zarzakh alone, a star.
          operationId,
          orbitId,
          positionX: optionalNumber(position.x),
          positionY: optionalNumber(position.y),
          positionZ: optionalNumber(position.z),
          isDeleted: false,
        };
      },
    });
    return { stats: { stations }, elapsed: performance.now() - start };
  },
});
