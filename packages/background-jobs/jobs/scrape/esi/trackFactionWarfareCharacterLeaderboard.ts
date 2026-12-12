import { getFwLeaderboardsCharacters } from "@jitaspace/esi-client";

import type { ChangeLogStore } from "../../../helpers/changeLog.ts";
import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { trackChangeLog } from "../../../helpers/changeLog.ts";
import { leaderboardEntries } from "../../../helpers/factionWarfareLeaderboard.ts";

/** A hung ESI request fails fast, so a retry runs well before the next poll. */
const ESI_TIMEOUT_MS = 30_000;

export const FACTION_WARFARE_CHARACTER_LEADERBOARD: ChangeLogStore = {
  endpoint: "/fw/leaderboards/characters",
  archive: "faction-warfare-leaderboards-characters",
  table: "FactionWarfareCharacterLeaderboard",
  keys: [
    { name: "stat", type: "text", from: "stat" },
    { name: "period", type: "text", from: "period" },
    { name: "characterId", type: "int", from: "character_id" },
  ],
  values: [{ name: "amount", type: "int8", from: "amount" }],
  entries: leaderboardEntries,
};

export const trackFactionWarfareCharacterLeaderboard = defineJob<
  Record<string, never>
>({
  id: "esi-track-faction-warfare-character-leaderboard",
  name: "Track the faction warfare character leaderboard from ESI",
  // ESI rebuilds GET /fw/leaderboards/characters once a day, after downtime.
  trigger: { type: "cron", cron: "TZ=UTC 31 * * * *" },
  singleton: true,
  maxDurationSeconds: 3600,
  // A year of EVE Ref's archive is held in memory while it is put in order.
  machine: "medium-1x",
  description:
    "Record each change to ESI's faction warfare leaderboards of characters, with the history from EVE Ref's archive",
  handler: (ctx) =>
    trackChangeLog(
      prisma,
      FACTION_WARFARE_CHARACTER_LEADERBOARD,
      () =>
        getFwLeaderboardsCharacters(undefined, {
          signal: AbortSignal.timeout(ESI_TIMEOUT_MS),
        }),
      ctx.logger,
    ),
});
