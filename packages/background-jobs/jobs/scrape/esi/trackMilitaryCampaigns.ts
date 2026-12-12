import type { ChangeLogStore } from "../../../helpers/changeLog.ts";
import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { trackChangeLog } from "../../../helpers/changeLog.ts";
import {
  campaignEntries,
  fetchMilitaryCampaigns,
  objectiveEntries,
} from "../../../helpers/militaryCampaignProgress.ts";

/** A hung ESI request fails fast, so a retry runs well before the next poll. */
const ESI_TIMEOUT_MS = 30_000;

const participants = (field: string) => (entry: Record<string, unknown>) =>
  (entry.participants as Record<string, unknown> | null | undefined)?.[field];

export const MILITARY_CAMPAIGN_STATES: ChangeLogStore = {
  endpoint: "/military-campaigns",
  archive: "military-campaigns",
  table: "MilitaryCampaignState",
  keys: [{ name: "militaryCampaignId", type: "text", from: "id" }],
  values: [
    { name: "state", type: "text", from: "state" },
    { name: "progress", type: "int8", from: "progress" },
    { name: "started", type: "timestamp", from: "started" },
    { name: "finished", type: "timestamp", from: "finished" },
  ],
  entries: campaignEntries,
};

export const MILITARY_CAMPAIGN_OBJECTIVE_STATES: ChangeLogStore = {
  endpoint: "/military-campaigns/{campaign_id}/objectives",
  archive: "military-campaigns",
  table: "MilitaryCampaignObjectiveState",
  keys: [
    { name: "militaryCampaignId", type: "text", from: "campaign_id" },
    { name: "militaryCampaignObjectiveId", type: "text", from: "id" },
  ],
  values: [
    { name: "state", type: "text", from: "state" },
    { name: "progress", type: "int8", from: "progress" },
    { name: "participantsTotal", type: "int", from: participants("total") },
    {
      name: "participantsCommitted",
      type: "int",
      from: participants("committed"),
    },
    {
      name: "participantsContributors",
      type: "int",
      from: participants("contributors"),
    },
    { name: "lastModified", type: "timestamp", from: "last_modified" },
    { name: "started", type: "timestamp", from: "started" },
    { name: "finished", type: "timestamp", from: "finished" },
  ],
  entries: objectiveEntries,
};

export const trackMilitaryCampaigns = defineJob<Record<string, never>>({
  id: "esi-track-military-campaigns",
  name: "Track military campaigns from ESI",
  // ESI refreshes the campaigns every minute; an hourly reading is what EVE
  // Ref keeps too.
  trigger: { type: "cron", cron: "TZ=UTC 12 * * * *" },
  singleton: true,
  // Two logs, each with its own half hour to replay EVE Ref's archive.
  maxDurationSeconds: 5400,
  machine: "medium-1x",
  description:
    "Record each change to the state and progress of ESI's military campaigns and their objectives, with the history from EVE Ref's archive",
  handler: async (ctx) => {
    // Both logs are read from the same document, so ESI is asked once.
    let poll: ReturnType<typeof fetchMilitaryCampaigns> | undefined;
    const pollEsi = () => (poll ??= fetchMilitaryCampaigns(ESI_TIMEOUT_MS));
    const campaigns = await trackChangeLog(
      prisma,
      MILITARY_CAMPAIGN_STATES,
      pollEsi,
      ctx.logger,
    );
    const objectives = await trackChangeLog(
      prisma,
      MILITARY_CAMPAIGN_OBJECTIVE_STATES,
      pollEsi,
      ctx.logger,
    );
    return {
      stats: { campaigns: campaigns.stats, objectives: objectives.stats },
    };
  },
});
