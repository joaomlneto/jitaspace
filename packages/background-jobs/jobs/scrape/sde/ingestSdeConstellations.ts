import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { ingestSdeTable, toConstellationRow } from "../../../helpers";

export interface IngestSdeConstellationsEventPayload {
  data: Record<string, never>;
}

export const ingestSdeConstellations = defineJob<
  IngestSdeConstellationsEventPayload["data"]
>({
  id: "ingest-sde-constellations",
  fills: "Constellation",
  name: "Ingest SDE Constellations",
  description:
    "Download the SDE and ingest mapConstellations.yaml into the Constellation table.",
  trigger: { type: "event" },
  singleton: true,
  maxDurationSeconds: 1800,
  handler: async () => {
    const start = performance.now();
    const constellations = await ingestSdeTable({
      filename: "mapConstellations.yaml",
      idField: "constellationId",
      delegate: prisma.constellation,
      toRow: toConstellationRow,
    });
    return { stats: { constellations }, elapsed: performance.now() - start };
  },
});
