import {
  getUniverseSystemKills,
  getUniverseSystemKillsQueryResponseSchema,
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

export type SystemKillsRow = Prisma.SolarSystemKillsCreateManyInput & {
  observedAt: Date;
};

export const SYSTEM_KILLS: SystemActivityStore<SystemKillsRow> = {
  archive: "system-kills",
  read: readSystemActivity(
    getUniverseSystemKillsQueryResponseSchema,
    (entry, observedAt) => ({
      observedAt,
      solarSystemId: entry.system_id,
      shipKills: entry.ship_kills,
      npcKills: entry.npc_kills,
      podKills: entry.pod_kills,
    }),
  ),
  total: (row) => row.shipKills + row.npcKills + row.podKills,
  insert: (db, rows) =>
    db.solarSystemKills.createMany({ data: rows, skipDuplicates: true }),
  readings: async (db, after, upTo) =>
    (
      await db.solarSystemKills.groupBy({
        by: ["observedAt"],
        where: { observedAt: { gt: after, lte: upTo } },
        _count: { _all: true },
        _sum: { shipKills: true, npcKills: true, podKills: true },
      })
    ).map(({ observedAt, _count, _sum }) => ({
      observedAt,
      systems: _count._all,
      total:
        (_sum.shipKills ?? 0) + (_sum.npcKills ?? 0) + (_sum.podKills ?? 0),
    })),
};

export const trackSystemKills = defineJob<Record<string, never>>({
  id: "esi-track-system-kills",
  name: "Track system kills from ESI",
  // ESI caches GET /universe/system_kills for an hour, so polling more often
  // sees nothing new.
  trigger: { type: "cron", cron: "TZ=UTC 55 * * * *" },
  singleton: true,
  maxDurationSeconds: 300,
  description:
    "Record the hourly ship, capsule and NPC kills per solar system from ESI",
  handler: async (ctx) =>
    trackSystemActivity(
      prisma,
      SYSTEM_KILLS,
      await getUniverseSystemKills(undefined, {
        signal: AbortSignal.timeout(ESI_TIMEOUT_MS),
      }),
      ctx.logger,
    ),
});
