import { getIndustryFacilities } from "@jitaspace/esi-client";

import { defineJob } from "../../../core";
import {
  loadLatestIndustryFacilities,
  readIndustryFacilities,
  storeIndustryFacilities,
} from "../../../helpers/industryFacilities.ts";
import { observedAtFromLastModified } from "../../../helpers/planInsurancePriceUpdates.ts";
import { ESI_TIMEOUT_MS } from "../../../helpers/trackSystemActivity.ts";

export const trackIndustryFacilities = defineJob<Record<string, never>>({
  id: "esi-track-industry-facilities",
  name: "Track industry facilities from ESI",
  // ESI caches GET /industry/facilities for an hour; the list itself changes
  // a few times a year.
  trigger: { type: "cron", cron: "TZ=UTC 40 * * * *" },
  singleton: true,
  maxDurationSeconds: 300,
  description:
    "Record each change to ESI's list of industry facilities (owner, location, type and tax), and each facility it stops listing",
  handler: async (ctx) => {
    const response = await getIndustryFacilities(undefined, {
      signal: AbortSignal.timeout(ESI_TIMEOUT_MS),
    });
    // Taken after the response: a poll that itself refreshes ESI's cache gets
    // a Last-Modified later than any time taken before the request.
    const observedAt = observedAtFromLastModified(
      response.headers["last-modified"],
      new Date(),
    );
    const reading = readIndustryFacilities(response.data);
    if (reading === null) throw new Error("ESI returned no facilities");

    const { latest, newest } = await loadLatestIndustryFacilities();
    // A stale copy from ESI's cache, or a reading already stored.
    const isNewer = newest === null || observedAt > newest;
    const stats = {
      observedAt: observedAt.toISOString(),
      facilities: reading.size,
      ...(isNewer
        ? await storeIndustryFacilities(latest, reading, observedAt)
        : { newest: newest.toISOString(), rows: 0 }),
    };
    ctx.logger.info("Industry facilities run done", stats);
    return { stats };
  },
});
