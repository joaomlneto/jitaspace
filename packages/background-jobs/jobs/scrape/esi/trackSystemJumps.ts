import {
  getUniverseSystemJumps,
  getUniverseSystemJumpsQueryResponseSchema,
} from "@jitaspace/esi-client";

import type { SystemActivityStore } from "../../../helpers/systemActivity.ts";
import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { readSystemActivity } from "../../../helpers/systemActivity.ts";
import {
  ESI_TIMEOUT_MS,
  trackSystemActivity,
} from "../../../helpers/trackSystemActivity.ts";

export const SYSTEM_JUMPS: SystemActivityStore = {
  archive: "system-jumps",
  read: readSystemActivity(getUniverseSystemJumpsQueryResponseSchema, [
    (entry) => entry.ship_jumps,
  ]),
  snapshots: (db, after, upTo) =>
    db.solarSystemJumpsSnapshot.findMany({
      where: { observedAt: { gt: after, lte: upTo } },
      select: { observedAt: true, source: true },
    }),
  insert: async (tx, { observedAt, source, systemIds, counts }) => {
    await tx.$executeRaw`
      INSERT INTO "SolarSystemJumps" ("observedAt", "solarSystemId", "shipJumps")
      SELECT ${observedAt}::timestamptz AT TIME ZONE 'UTC', *
      FROM unnest(${systemIds}::int[], ${counts[0] ?? []}::int[])
      ON CONFLICT DO NOTHING`;
    await tx.solarSystemJumpsSnapshot.createMany({
      data: [{ observedAt, source, systemCount: systemIds.length }],
      skipDuplicates: true,
    });
  },
};

export const trackSystemJumps = defineJob<Record<string, never>>({
  id: "esi-track-system-jumps",
  name: "Track system jumps from ESI",
  // ESI caches GET /universe/system_jumps for an hour, so polling more often
  // sees nothing new.
  trigger: { type: "cron", cron: "TZ=UTC 25 * * * *" },
  singleton: true,
  maxDurationSeconds: 3600,
  // A yearly EVE Ref tarball is decompressed in memory, entry by entry.
  machine: "medium-1x",
  description:
    "Record the hourly ship jumps per solar system from ESI, with the history and any missed hours from EVE Ref's archive",
  handler: async (ctx) =>
    trackSystemActivity(
      prisma,
      SYSTEM_JUMPS,
      await getUniverseSystemJumps(undefined, {
        signal: AbortSignal.timeout(ESI_TIMEOUT_MS),
      }),
      ctx.logger,
    ),
});
