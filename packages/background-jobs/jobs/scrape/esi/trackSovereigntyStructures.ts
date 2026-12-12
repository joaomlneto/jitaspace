import { client } from "@jitaspace/esi-client";

import type { ChangeLogStore } from "../../../helpers/changeLog.ts";
import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { trackChangeLog } from "../../../helpers/changeLog.ts";

/** A hung ESI request fails fast, so a retry runs well before the next poll. */
const ESI_TIMEOUT_MS = 30_000;

// ESI still serves the route, but it is no longer in the OpenAPI document the
// client is generated from, so there is no generated function for it.
const SOVEREIGNTY_STRUCTURES_URL =
  "https://esi.evetech.net/sovereignty/structures";

export const SOVEREIGNTY_STRUCTURES: ChangeLogStore = {
  endpoint: "/sovereignty/structures",
  archive: "sovereignty-structures",
  table: "SovereigntyStructure",
  keys: [{ name: "structureId", type: "int8", from: "structure_id" }],
  values: [
    { name: "structureTypeId", type: "int", from: "structure_type_id" },
    { name: "solarSystemId", type: "int", from: "solar_system_id" },
    { name: "allianceId", type: "int", from: "alliance_id" },
    {
      name: "vulnerabilityOccupancyLevel",
      type: "float8",
      from: "vulnerability_occupancy_level",
    },
    {
      name: "vulnerableStartTime",
      type: "timestamp",
      from: "vulnerable_start_time",
    },
    {
      name: "vulnerableEndTime",
      type: "timestamp",
      from: "vulnerable_end_time",
    },
  ],
};

export const trackSovereigntyStructures = defineJob<Record<string, never>>({
  id: "esi-track-sovereignty-structures",
  name: "Track sovereignty structures from ESI",
  // ESI caches GET /sovereignty/structures for five minutes; a structure's
  // vulnerability window moves once a day.
  trigger: { type: "cron", cron: "TZ=UTC 45 * * * *" },
  singleton: true,
  maxDurationSeconds: 3600,
  // A year of EVE Ref's archive is held in memory while it is put in order.
  machine: "medium-1x",
  description:
    "Record each change to ESI's list of sovereignty structures and their vulnerability windows, with the history from EVE Ref's archive",
  handler: (ctx) =>
    trackChangeLog(
      prisma,
      SOVEREIGNTY_STRUCTURES,
      () =>
        client<unknown>({
          method: "GET",
          url: SOVEREIGNTY_STRUCTURES_URL,
          signal: AbortSignal.timeout(ESI_TIMEOUT_MS),
        }),
      ctx.logger,
    ),
});
