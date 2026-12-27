import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import {
  ingestSdeTable,
  loadSdeFileIds,
  loadSdeFiles,
  present,
  toTypeRow,
} from "../../../helpers";

export interface IngestSdeTypesEventPayload {
  data: Record<string, never>;
}

export const ingestSdeTypes = defineJob<IngestSdeTypesEventPayload["data"]>({
  id: "ingest-sde-types",
  fills: "Type",
  name: "Ingest SDE Types",
  description: "Download the SDE and ingest types.yaml into the Type table.",
  trigger: { type: "event" },
  singleton: true,
  maxDurationSeconds: 3600,
  handler: async () => {
    const start = performance.now();
    const files = await loadSdeFiles(["types.yaml"]);
    // The SDE has dangling type references (e.g. ~85 type graphicIDs are absent
    // from graphics.yaml), so drop any optional FK ref that isn't really there.
    const graphicIds = await loadSdeFileIds("graphics.yaml");
    const iconIds = await loadSdeFileIds("icons.yaml");
    const marketGroupIds = await loadSdeFileIds("marketGroups.yaml");
    const shipTreeGroupIds = await loadSdeFileIds("shipTreeGroups.yaml");
    // 59 of the 1,376 `factionID` values name a faction absent from
    // factions.yaml (they are NPC corporation ids), so guard this one too.
    // `raceID` and `metaGroupID` have no dangling values and need no guard.
    const factionIds = await loadSdeFileIds("factions.yaml");

    // This job is the only writer of Type: ESI stopped serving
    // /universe/types at compatibility date 2026-11-19. Values are stored as
    // the SDE has them, so a field the SDE omits is null — ESI used to report
    // 0 for a missing mass/capacity/volume/packaged volume and 1 for a
    // missing radius.
    const types = await ingestSdeTable({
      filename: "types.yaml",
      records: files["types.yaml"],
      idField: "typeId",
      delegate: prisma.type,
      toRow: (record, id) => {
        const row = toTypeRow(record, id);
        return {
          ...row,
          graphicId: present(graphicIds, row.graphicId),
          iconId: present(iconIds, row.iconId),
          marketGroupId: present(marketGroupIds, row.marketGroupId),
          shipTreeGroupId: present(shipTreeGroupIds, row.shipTreeGroupId),
          factionId: present(factionIds, row.factionId),
        };
      },
    });
    return { stats: { types }, elapsed: performance.now() - start };
  },
});
