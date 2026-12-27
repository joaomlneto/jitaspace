import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { ingestSdeTable, loadSdeFiles } from "../../../helpers";
import { toBloodlineRow } from "../../../helpers/sdeRows";

export interface IngestSdeBloodlinesEventPayload {
  data: Record<string, never>;
}

export const ingestSdeBloodlines = defineJob<
  IngestSdeBloodlinesEventPayload["data"]
>({
  id: "ingest-sde-bloodlines",
  fills: "Bloodline",
  name: "Ingest SDE Bloodlines",
  description:
    "Download the SDE and ingest bloodlines.yaml into the Bloodline table.",
  trigger: { type: "event" },
  singleton: true,
  maxDurationSeconds: 1800,
  handler: async () => {
    const start = performance.now();
    const files = await loadSdeFiles(["bloodlines.yaml", "races.yaml"]);
    const races = new Map(
      Object.entries(files["races.yaml"]).map(([raceId, race]) => [
        Number(raceId),
        race as Record<string, unknown>,
      ]),
    );

    const bloodlines = await ingestSdeTable({
      filename: "bloodlines.yaml",
      records: files["bloodlines.yaml"],
      idField: "bloodlineId",
      delegate: prisma.bloodline,
      toRow: (record, id) => toBloodlineRow(record, id, races),
    });
    return { stats: { bloodlines }, elapsed: performance.now() - start };
  },
});
