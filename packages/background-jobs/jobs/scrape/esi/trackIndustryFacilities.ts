import { getIndustryFacilities } from "@jitaspace/esi-client";

import type { ChangeLogStore } from "../../../helpers/changeLog.ts";
import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { trackChangeLog } from "../../../helpers/changeLog.ts";

/** A hung ESI request fails fast, so a retry runs well before the next poll. */
const ESI_TIMEOUT_MS = 30_000;

export const INDUSTRY_FACILITIES: ChangeLogStore = {
  endpoint: "/industry/facilities",
  archive: "industry-facilities",
  table: "IndustryFacility",
  keys: [{ name: "facilityId", type: "int8", from: "facility_id" }],
  values: [
    { name: "ownerId", type: "int", from: "owner_id" },
    { name: "regionId", type: "int", from: "region_id" },
    { name: "solarSystemId", type: "int", from: "solar_system_id" },
    { name: "typeId", type: "int", from: "type_id" },
    { name: "tax", type: "float8", from: "tax" },
  ],
};

export const trackIndustryFacilities = defineJob<Record<string, never>>({
  id: "esi-track-industry-facilities",
  name: "Track industry facilities from ESI",
  // ESI caches GET /industry/facilities for an hour.
  trigger: { type: "cron", cron: "TZ=UTC 40 * * * *" },
  singleton: true,
  maxDurationSeconds: 3600,
  // A year of EVE Ref's archive is held in memory while it is put in order.
  machine: "medium-1x",
  description:
    "Record each change to ESI's list of NPC industry facilities and their tax, with the history from EVE Ref's archive",
  handler: (ctx) =>
    trackChangeLog(
      prisma,
      INDUSTRY_FACILITIES,
      () =>
        getIndustryFacilities(undefined, {
          signal: AbortSignal.timeout(ESI_TIMEOUT_MS),
        }),
      ctx.logger,
    ),
});
