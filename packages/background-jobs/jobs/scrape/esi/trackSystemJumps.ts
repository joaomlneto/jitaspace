import {
  getUniverseSystemJumps,
  getUniverseSystemJumpsQueryResponseSchema,
} from "@jitaspace/esi-client";

import type { Prisma } from "../../../db";
import type { SystemActivityStore } from "../../../helpers/systemActivity.ts";
import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { readSystemActivity } from "../../../helpers/systemActivity.ts";
import {
  ESI_TIMEOUT_MS,
  trackSystemActivity,
} from "../../../helpers/trackSystemActivity.ts";

export type SystemJumpsRow = Prisma.SolarSystemJumpsCreateManyInput & {
  observedAt: Date;
};

export const SYSTEM_JUMPS: SystemActivityStore<SystemJumpsRow> = {
  archive: "system-jumps",
  read: readSystemActivity(
    getUniverseSystemJumpsQueryResponseSchema,
    (entry, observedAt) => ({
      observedAt,
      solarSystemId: entry.system_id,
      shipJumps: entry.ship_jumps,
    }),
  ),
  total: (row) => row.shipJumps,
  insert: (db, rows) =>
    db.solarSystemJumps.createMany({ data: rows, skipDuplicates: true }),
  readings: async (db, after, upTo) =>
    (
      await db.solarSystemJumps.groupBy({
        by: ["observedAt"],
        where: { observedAt: { gt: after, lte: upTo } },
        _count: { _all: true },
        _sum: { shipJumps: true },
      })
    ).map(({ observedAt, _count, _sum }) => ({
      observedAt,
      systems: _count._all,
      total: _sum.shipJumps ?? 0,
    })),
};

export const trackSystemJumps = defineJob<Record<string, never>>({
  id: "esi-track-system-jumps",
  name: "Track system jumps from ESI",
  // ESI caches GET /universe/system_jumps for an hour, so polling more often
  // sees nothing new.
  trigger: { type: "cron", cron: "TZ=UTC 25 * * * *" },
  singleton: true,
  maxDurationSeconds: 300,
  description: "Record the hourly ship jumps per solar system from ESI",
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
