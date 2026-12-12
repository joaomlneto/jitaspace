import { getUniverseStructures } from "@jitaspace/esi-client";

import type { ChangeLogStore } from "../../../helpers/changeLog.ts";
import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { trackChangeLog } from "../../../helpers/changeLog.ts";

/** A hung ESI request fails fast, so a retry runs well before the next poll. */
const ESI_TIMEOUT_MS = 30_000;

export const PUBLIC_STRUCTURES: ChangeLogStore = {
  endpoint: "/universe/structures",
  archive: "universe-structures",
  table: "PublicStructure",
  keys: [{ name: "structureId", type: "int8", from: "structure_id" }],
  values: [],
  // The response is a bare list of ids.
  entries: (response) =>
    Array.isArray(response)
      ? response.map((id: unknown) => ({ structure_id: id }))
      : null,
};

export const trackPublicStructures = defineJob<Record<string, never>>({
  id: "esi-track-public-structures",
  name: "Track public structures from ESI",
  // ESI caches GET /universe/structures for an hour.
  trigger: { type: "cron", cron: "TZ=UTC 0 * * * *" },
  singleton: true,
  maxDurationSeconds: 3600,
  // A year of EVE Ref's archive is held in memory while it is put in order.
  machine: "medium-1x",
  description:
    "Record when each structure enters and leaves ESI's list of public structures, with the history from EVE Ref's archive",
  handler: (ctx) =>
    trackChangeLog(
      prisma,
      PUBLIC_STRUCTURES,
      () =>
        getUniverseStructures(undefined, undefined, {
          signal: AbortSignal.timeout(ESI_TIMEOUT_MS),
        }),
      ctx.logger,
    ),
});
