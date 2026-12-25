import type { BackfillChangeLogPayload } from "../../../helpers/backfillChangeLog.ts";
import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { backfillChangeLog } from "../../../helpers/backfillChangeLog.ts";
import {
  loadLatestSovereigntyCampaigns,
  readSovereigntyCampaigns,
  stitchSovereigntyCampaigns,
  storeSovereigntyCampaigns,
} from "../../../helpers/sovereigntyCampaigns.ts";

const ID = "backfill-everef-sovereignty-campaigns";

/**
 * Fills SovereigntyCampaign from EVE Ref's archive of GET
 * /sovereignty/campaigns
 * (https://data.everef.net/sovereignty-campaigns/history/, from 2017-11-29):
 * every reading up to the first poll, stored as the hourly
 * `esi-track-sovereignty-campaigns` would have. See backfillChangeLog.
 *
 * A one-off, triggered by hand, best soon after the hourly job's first run: a
 * campaign that ended between the archive's last reading and that run is only
 * marked over by the first run after the backfill.
 */
export const backfillEveRefSovereigntyCampaigns =
  defineJob<BackfillChangeLogPayload>({
    id: ID,
    name: "Backfill sovereignty campaigns from EVE Ref",
    trigger: { type: "event" },
    concurrencyLimit: 1,
    retries: 3,
    maxDurationSeconds: 3600,
    machine: "medium-1x",
    description:
      "Import EVE Ref's archive of ESI's sovereignty campaigns (November 2017 onwards), up to the first hourly poll",
    handler: (ctx) =>
      backfillChangeLog(
        {
          jobId: ID,
          label: "Sovereignty campaigns",
          archive: "sovereignty-campaigns",
          firstRowAt: async () =>
            (
              await prisma.sovereigntyCampaign.aggregate({
                _min: { validFrom: true },
              })
            )._min.validFrom,
          read: readSovereigntyCampaigns,
          loadLatest: async (before) =>
            (await loadLatestSovereigntyCampaigns(before)).latest,
          store: storeSovereigntyCampaigns,
          stitch: stitchSovereigntyCampaigns,
        },
        ctx,
      ),
  });
