import type { Prisma } from "../../../db";
import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import {
  ingestSdeCompositeTable,
  ingestSdeTable,
  loadSdeFile,
  loadSdeFileIds,
  present,
  toSolarSystemRow,
} from "../../../helpers";

export interface IngestSdeSolarSystemsEventPayload {
  data: Record<string, never>;
}

export const ingestSdeSolarSystems = defineJob<
  IngestSdeSolarSystemsEventPayload["data"]
>({
  id: "ingest-sde-solar-systems",
  fills: "SolarSystem",
  name: "Ingest SDE Solar Systems",
  description:
    "Download the SDE and ingest mapSolarSystems.yaml into the SolarSystem table.",
  trigger: { type: "event" },
  singleton: true,
  maxDurationSeconds: 1800,
  handler: async () => {
    const start = performance.now();
    const data = await loadSdeFile("mapSolarSystems.yaml");
    // `factionID` is an optional FK; guard it against factions.yaml so a system
    // referencing a faction the SDE dropped lands as null instead of failing.
    // `loadSdeFileIds` keeps only the id projection, not the parsed records.
    const factionIds = await loadSdeFileIds("factions.yaml");

    // `securityStatus` is a Decimal column; build it as a Decimal so the diff
    // compares like-for-like against the value Prisma returns from the DB.
    const solarSystems = await ingestSdeTable({
      filename: "mapSolarSystems.yaml",
      records: data,
      idField: "solarSystemId",
      delegate: prisma.solarSystem,
      toRow: (record, id) => {
        const row = toSolarSystemRow(record, id);
        return { ...row, factionId: present(factionIds, row.factionId) };
      },
    });

    const anchorCategories: Prisma.SolarSystemDisallowedAnchorCategoryCreateManyInput[] =
      [];
    const anchorGroups: Prisma.SolarSystemDisallowedAnchorGroupCreateManyInput[] =
      [];
    for (const [key, value] of Object.entries(data)) {
      const solarSystemId = Number(key);
      const record = value as {
        disallowedAnchorCategories?: number[];
        disallowedAnchorGroups?: number[];
      };
      for (const categoryId of record.disallowedAnchorCategories ?? []) {
        anchorCategories.push({
          solarSystemId,
          categoryId: Number(categoryId),
          isDeleted: false,
        });
      }
      for (const groupId of record.disallowedAnchorGroups ?? []) {
        anchorGroups.push({
          solarSystemId,
          groupId: Number(groupId),
          isDeleted: false,
        });
      }
    }

    const scopeIds = Object.keys(data).map(Number);
    const disallowedAnchorCategories = await ingestSdeCompositeTable({
      delegate: prisma.solarSystemDisallowedAnchorCategory,
      rows: anchorCategories,
      keyFields: ["solarSystemId", "categoryId"],
      scopeField: "solarSystemId",
      scopeIds,
    });
    const disallowedAnchorGroups = await ingestSdeCompositeTable({
      delegate: prisma.solarSystemDisallowedAnchorGroup,
      rows: anchorGroups,
      keyFields: ["solarSystemId", "groupId"],
      scopeField: "solarSystemId",
      scopeIds,
    });

    return {
      stats: {
        solarSystems,
        disallowedAnchorCategories,
        disallowedAnchorGroups,
      },
      elapsed: performance.now() - start,
    };
  },
});
