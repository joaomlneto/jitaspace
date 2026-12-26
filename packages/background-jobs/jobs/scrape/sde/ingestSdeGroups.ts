import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { ingestSdeTable, toGroupRow } from "../../../helpers";

export interface IngestSdeGroupsEventPayload {
  data: Record<string, never>;
}

export const ingestSdeGroups = defineJob<IngestSdeGroupsEventPayload["data"]>({
  id: "ingest-sde-groups",
  fills: "Group",
  name: "Ingest SDE Groups",
  description: "Download the SDE and ingest groups.yaml into the Group table.",
  trigger: { type: "event" },
  singleton: true,
  maxDurationSeconds: 1800,
  handler: async () => {
    const start = performance.now();
    const groups = await ingestSdeTable({
      filename: "groups.yaml",
      idField: "groupId",
      delegate: prisma.group,
      toRow: toGroupRow,
    });
    return { stats: { groups }, elapsed: performance.now() - start };
  },
});
