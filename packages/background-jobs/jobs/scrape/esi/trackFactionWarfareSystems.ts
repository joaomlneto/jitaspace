import { getFwSystems } from "@jitaspace/esi-client";

import type { ChangeLogStore } from "../../../helpers/changeLog.ts";
import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { trackChangeLog } from "../../../helpers/changeLog.ts";

/** A hung ESI request fails fast, so a retry runs well before the next poll. */
const ESI_TIMEOUT_MS = 30_000;

export const FACTION_WARFARE_SYSTEMS: ChangeLogStore = {
  endpoint: "/fw/systems",
  archive: "faction-warfare-systems",
  table: "FactionWarfareSystem",
  keys: [{ name: "solarSystemId", type: "int", from: "solar_system_id" }],
  values: [
    { name: "ownerFactionId", type: "int", from: "owner_faction_id" },
    { name: "occupierFactionId", type: "int", from: "occupier_faction_id" },
    { name: "contested", type: "text", from: "contested" },
    { name: "victoryPoints", type: "int", from: "victory_points" },
    {
      name: "victoryPointsThreshold",
      type: "int",
      from: "victory_points_threshold",
    },
  ],
};

export const trackFactionWarfareSystems = defineJob<Record<string, never>>({
  id: "esi-track-faction-warfare-systems",
  name: "Track faction warfare systems from ESI",
  // ESI caches GET /fw/systems for half an hour.
  trigger: { type: "cron", cron: "TZ=UTC 10 * * * *" },
  singleton: true,
  maxDurationSeconds: 3600,
  // A year of EVE Ref's archive is held in memory while it is put in order.
  machine: "medium-1x",
  description:
    "Record each change to the owner, occupier, contested state and victory points of ESI's faction warfare systems, with the history from EVE Ref's archive",
  handler: (ctx) =>
    trackChangeLog(
      prisma,
      FACTION_WARFARE_SYSTEMS,
      () =>
        getFwSystems(undefined, {
          signal: AbortSignal.timeout(ESI_TIMEOUT_MS),
        }),
      ctx.logger,
    ),
});
