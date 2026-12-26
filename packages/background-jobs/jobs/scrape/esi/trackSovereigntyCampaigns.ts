import { getSovereigntyCampaigns } from "@jitaspace/esi-client";

import { defineJob } from "../../../core";
import { POLL_REFERENCES_MS } from "../../../helpers/ensureReferences.ts";
import { observedAtFromLastModified } from "../../../helpers/planInsurancePriceUpdates.ts";
import {
  loadLatestSovereigntyCampaigns,
  readSovereigntyCampaigns,
  storeSovereigntyCampaigns,
} from "../../../helpers/sovereigntyCampaigns.ts";
import { ESI_TIMEOUT_MS } from "../../../helpers/trackSystemActivity.ts";

export const trackSovereigntyCampaigns = defineJob<Record<string, never>>({
  id: "esi-track-sovereignty-campaigns",
  name: "Track sovereignty campaigns from ESI",
  // ESI refreshes GET /sovereignty/campaigns every few seconds; an hourly
  // reading catches each campaign and how its score stood, not every node.
  trigger: { type: "cron", cron: "TZ=UTC 50 * * * *" },
  singleton: true,
  maxDurationSeconds: 300,
  description:
    "Record each change to ESI's sovereignty campaigns and their scores, and each campaign it stops listing",
  handler: async (ctx) => {
    const response = await getSovereigntyCampaigns(undefined, {
      signal: AbortSignal.timeout(ESI_TIMEOUT_MS),
    });
    // Taken after the response: a poll that itself refreshes ESI's cache gets
    // a Last-Modified later than any time taken before the request.
    const observedAt = observedAtFromLastModified(
      response.headers["last-modified"],
      new Date(),
    );
    const reading = readSovereigntyCampaigns(response.data);
    if (reading === null) {
      throw new Error("ESI's sovereignty campaigns are not a list of them");
    }

    const { latest, newest } = await loadLatestSovereigntyCampaigns();
    // A stale copy from ESI's cache, or a reading already stored.
    const isNewer = newest === null || observedAt > newest;
    const stats = {
      observedAt: observedAt.toISOString(),
      campaigns: reading.size,
      ...(isNewer
        ? await storeSovereigntyCampaigns(latest, reading, observedAt, {
            withinMs: POLL_REFERENCES_MS,
          })
        : { newest: newest.toISOString(), rows: 0 }),
    };
    ctx.logger.info("Sovereignty campaigns run done", stats);
    return { stats };
  },
});
