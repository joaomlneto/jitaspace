import { getFwStats } from "@jitaspace/esi-client";

import type { ChangeLogStore } from "../../../helpers/changeLog.ts";
import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { trackChangeLog } from "../../../helpers/changeLog.ts";

/** A hung ESI request fails fast, so a retry runs well before the next poll. */
const ESI_TIMEOUT_MS = 30_000;

/** `entry[group][field]`: the kills and victory points come as nested objects. */
const nested =
  (group: string, field: string) => (entry: Record<string, unknown>) =>
    (entry[group] as Record<string, unknown> | null | undefined)?.[field];

export const FACTION_WARFARE_STATS: ChangeLogStore = {
  endpoint: "/fw/stats",
  archive: "faction-warfare-stats",
  table: "FactionWarfareStats",
  keys: [{ name: "factionId", type: "int", from: "faction_id" }],
  values: [
    { name: "pilots", type: "int", from: "pilots" },
    { name: "systemsControlled", type: "int", from: "systems_controlled" },
    { name: "killsYesterday", type: "int", from: nested("kills", "yesterday") },
    { name: "killsLastWeek", type: "int", from: nested("kills", "last_week") },
    { name: "killsTotal", type: "int", from: nested("kills", "total") },
    {
      name: "victoryPointsYesterday",
      type: "int8",
      from: nested("victory_points", "yesterday"),
    },
    {
      name: "victoryPointsLastWeek",
      type: "int8",
      from: nested("victory_points", "last_week"),
    },
    {
      name: "victoryPointsTotal",
      type: "int8",
      from: nested("victory_points", "total"),
    },
  ],
};

export const trackFactionWarfareStats = defineJob<Record<string, never>>({
  id: "esi-track-faction-warfare-stats",
  name: "Track faction warfare statistics from ESI",
  // ESI rebuilds GET /fw/stats once a day, after downtime.
  trigger: { type: "cron", cron: "TZ=UTC 15 * * * *" },
  singleton: true,
  maxDurationSeconds: 3600,
  // A year of EVE Ref's archive is held in memory while it is put in order.
  machine: "medium-1x",
  description:
    "Record each change to ESI's per-faction warfare statistics, with the history from EVE Ref's archive",
  handler: (ctx) =>
    trackChangeLog(
      prisma,
      FACTION_WARFARE_STATS,
      () =>
        getFwStats(undefined, { signal: AbortSignal.timeout(ESI_TIMEOUT_MS) }),
      ctx.logger,
    ),
});
