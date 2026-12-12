import { getFwLeaderboards } from "@jitaspace/esi-client";

import type { ChangeLogStore } from "../../../helpers/changeLog.ts";
import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { trackChangeLog } from "../../../helpers/changeLog.ts";
import { leaderboardEntries } from "../../../helpers/factionWarfareLeaderboard.ts";

/** A hung ESI request fails fast, so a retry runs well before the next poll. */
const ESI_TIMEOUT_MS = 30_000;

export const FACTION_WARFARE_FACTION_LEADERBOARD: ChangeLogStore = {
  endpoint: "/fw/leaderboards",
  archive: "faction-warfare-leaderboards",
  table: "FactionWarfareFactionLeaderboard",
  keys: [
    { name: "stat", type: "text", from: "stat" },
    { name: "period", type: "text", from: "period" },
    { name: "factionId", type: "int", from: "faction_id" },
  ],
  values: [{ name: "amount", type: "int8", from: "amount" }],
  entries: leaderboardEntries,
};

export const trackFactionWarfareFactionLeaderboard = defineJob<
  Record<string, never>
>({
  id: "esi-track-faction-warfare-faction-leaderboard",
  name: "Track the faction warfare faction leaderboard from ESI",
  // ESI rebuilds GET /fw/leaderboards once a day, after downtime.
  trigger: { type: "cron", cron: "TZ=UTC 30 * * * *" },
  singleton: true,
  maxDurationSeconds: 3600,
  // A year of EVE Ref's archive is held in memory while it is put in order.
  machine: "medium-1x",
  description:
    "Record each change to ESI's faction warfare leaderboards of factions, with the history from EVE Ref's archive",
  handler: (ctx) =>
    trackChangeLog(
      prisma,
      FACTION_WARFARE_FACTION_LEADERBOARD,
      () =>
        getFwLeaderboards(undefined, {
          signal: AbortSignal.timeout(ESI_TIMEOUT_MS),
        }),
      ctx.logger,
    ),
});
