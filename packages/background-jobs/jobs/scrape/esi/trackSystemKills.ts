import {
  getUniverseSystemKills,
  getUniverseSystemKillsQueryResponseSchema,
} from "@jitaspace/esi-client";

import type { SystemActivityStore } from "../../../helpers/systemActivity.ts";
import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { readSystemActivity } from "../../../helpers/systemActivity.ts";
import {
  ESI_TIMEOUT_MS,
  trackSystemActivity,
} from "../../../helpers/trackSystemActivity.ts";

export const SYSTEM_KILLS: SystemActivityStore = {
  archive: "system-kills",
  read: readSystemActivity(getUniverseSystemKillsQueryResponseSchema, [
    (entry) => entry.ship_kills,
    (entry) => entry.npc_kills,
    (entry) => entry.pod_kills,
  ]),
  snapshots: (db, after, upTo) =>
    db.solarSystemKillsSnapshot.findMany({
      where: { observedAt: { gt: after, lte: upTo } },
      select: { observedAt: true, source: true },
    }),
  insert: async (tx, { observedAt, source, systemIds, counts }) => {
    await tx.$executeRaw`
      INSERT INTO "SolarSystemKills"
        ("observedAt", "solarSystemId", "shipKills", "npcKills", "podKills")
      SELECT ${observedAt}::timestamptz AT TIME ZONE 'UTC', *
      FROM unnest(${systemIds}::int[], ${counts[0] ?? []}::int[],
                  ${counts[1] ?? []}::int[], ${counts[2] ?? []}::int[])
      ON CONFLICT DO NOTHING`;
    await tx.solarSystemKillsSnapshot.createMany({
      data: [{ observedAt, source, systemCount: systemIds.length }],
      skipDuplicates: true,
    });
  },
};

export const trackSystemKills = defineJob<Record<string, never>>({
  id: "esi-track-system-kills",
  name: "Track system kills from ESI",
  // ESI caches GET /universe/system_kills for an hour, so polling more often
  // sees nothing new.
  trigger: { type: "cron", cron: "TZ=UTC 55 * * * *" },
  singleton: true,
  maxDurationSeconds: 3600,
  // A yearly EVE Ref tarball is decompressed in memory, entry by entry.
  machine: "medium-1x",
  description:
    "Record the hourly ship, capsule and NPC kills per solar system from ESI, with the history and any missed hours from EVE Ref's archive",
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
