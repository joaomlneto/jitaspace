import type { BackfillChangeLogPayload } from "../../../helpers/backfillChangeLog.ts";
import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { backfillChangeLog } from "../../../helpers/backfillChangeLog.ts";
import {
  loadLatestIndustryFacilities,
  readIndustryFacilities,
  stitchIndustryFacilities,
  storeIndustryFacilities,
} from "../../../helpers/industryFacilities.ts";

const ID = "backfill-everef-industry-facilities";

/**
 * Fills IndustryFacility from EVE Ref's archive of GET /industry/facilities
 * (https://data.everef.net/industry-facilities/history/, from 2022-12-16):
 * every reading up to the first poll, stored as the hourly
 * `esi-track-industry-facilities` would have. See backfillChangeLog.
 *
 * A one-off, triggered by hand, best after the hourly job's first run.
 */
export const backfillEveRefIndustryFacilities =
  defineJob<BackfillChangeLogPayload>({
    id: ID,
    name: "Backfill industry facilities from EVE Ref",
    trigger: { type: "event" },
    concurrencyLimit: 1,
    retries: 3,
    maxDurationSeconds: 3600,
    // A yearly tarball is small, but unpacks to ~2 GB of JSON, read entry by
    // entry.
    machine: "medium-1x",
    description:
      "Import EVE Ref's archive of ESI's industry facilities (December 2022 onwards), up to the first hourly poll",
    handler: (ctx) =>
      backfillChangeLog(
        {
          jobId: ID,
          label: "Industry facilities",
          archive: "industry-facilities",
          firstRowAt: async () =>
            (
              await prisma.industryFacility.aggregate({
                _min: { validFrom: true },
              })
            )._min.validFrom,
          read: readIndustryFacilities,
          loadLatest: async (before) =>
            (await loadLatestIndustryFacilities(before)).latest,
          store: storeIndustryFacilities,
          stitch: stitchIndustryFacilities,
        },
        ctx,
      ),
  });
