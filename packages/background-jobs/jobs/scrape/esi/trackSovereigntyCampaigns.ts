import { getSovereigntyCampaigns } from "@jitaspace/esi-client";

import type { ChangeLogStore } from "../../../helpers/changeLog.ts";
import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { trackChangeLog } from "../../../helpers/changeLog.ts";

/** A hung ESI request fails fast, so a retry runs well before the next poll. */
const ESI_TIMEOUT_MS = 30_000;

export const SOVEREIGNTY_CAMPAIGNS: ChangeLogStore = {
  endpoint: "/sovereignty/campaigns",
  archive: "sovereignty-campaigns",
  table: "SovereigntyCampaign",
  keys: [{ name: "campaignId", type: "int", from: "campaign_id" }],
  values: [
    { name: "eventType", type: "text", from: "event_type" },
    { name: "structureId", type: "int8", from: "structure_id" },
    { name: "solarSystemId", type: "int", from: "solar_system_id" },
    { name: "constellationId", type: "int", from: "constellation_id" },
    { name: "defenderId", type: "int", from: "defender_id" },
    { name: "startTime", type: "timestamp", from: "start_time" },
    { name: "attackersScore", type: "float8", from: "attackers_score" },
    { name: "defenderScore", type: "float8", from: "defender_score" },
  ],
};

export const trackSovereigntyCampaigns = defineJob<Record<string, never>>({
  id: "esi-track-sovereignty-campaigns",
  name: "Track sovereignty campaigns from ESI",
  // ESI refreshes GET /sovereignty/campaigns every few seconds; an hourly
  // reading catches each campaign and how its score stood, not every node.
  trigger: { type: "cron", cron: "TZ=UTC 50 * * * *" },
  singleton: true,
  maxDurationSeconds: 3600,
  // A year of EVE Ref's archive is held in memory while it is put in order.
  machine: "medium-1x",
  description:
    "Record each change to ESI's list of sovereignty campaigns and their scores, with the history from EVE Ref's archive",
  handler: (ctx) =>
    trackChangeLog(
      prisma,
      SOVEREIGNTY_CAMPAIGNS,
      () =>
        getSovereigntyCampaigns(undefined, {
          signal: AbortSignal.timeout(ESI_TIMEOUT_MS),
        }),
      ctx.logger,
    ),
});
