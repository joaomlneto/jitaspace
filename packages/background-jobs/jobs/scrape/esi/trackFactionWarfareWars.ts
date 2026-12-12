import { getFwWars } from "@jitaspace/esi-client";

import type { ChangeLogStore } from "../../../helpers/changeLog.ts";
import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { trackChangeLog } from "../../../helpers/changeLog.ts";

/** A hung ESI request fails fast, so a retry runs well before the next poll. */
const ESI_TIMEOUT_MS = 30_000;

export const FACTION_WARFARE_WARS: ChangeLogStore = {
  endpoint: "/fw/wars",
  archive: "faction-warfare-wars",
  table: "FactionWarfareWar",
  keys: [
    { name: "factionId", type: "int", from: "faction_id" },
    { name: "againstId", type: "int", from: "against_id" },
  ],
  values: [],
};

export const trackFactionWarfareWars = defineJob<Record<string, never>>({
  id: "esi-track-faction-warfare-wars",
  name: "Track faction warfare wars from ESI",
  // ESI rebuilds GET /fw/wars once a day; the list itself changes about once
  // a decade.
  trigger: { type: "cron", cron: "TZ=UTC 20 * * * *" },
  singleton: true,
  maxDurationSeconds: 3600,
  // A year of EVE Ref's archive is held in memory while it is put in order.
  machine: "medium-1x",
  description:
    "Record each change to ESI's list of which factions are at war with which, with the history from EVE Ref's archive",
  handler: (ctx) =>
    trackChangeLog(
      prisma,
      FACTION_WARFARE_WARS,
      () =>
        getFwWars(undefined, { signal: AbortSignal.timeout(ESI_TIMEOUT_MS) }),
      ctx.logger,
    ),
});
