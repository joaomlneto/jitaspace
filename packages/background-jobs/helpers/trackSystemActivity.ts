import type { Db } from "@jitaspace/db";

import type { JobLogger } from "../core";
import type { SystemActivityStore } from "./systemActivity.ts";
import { observedAtFromLastModified } from "./planInsurancePriceUpdates.ts";
import {
  importEveRefSystemActivity,
  parseSystemActivity,
  recordEsiSystemActivity,
} from "./systemActivity.ts";

/** A hung ESI request fails fast, so a retry runs well before the next poll. */
export const ESI_TIMEOUT_MS = 30_000;

/** Minutes a run may spend importing from EVE Ref; the next run carries on. */
const EVEREF_BUDGET_MINUTES = 20;

/**
 * One run of a system-activity job: stores ESI's current reading, then
 * spends the rest of its budget on EVE Ref's archive.
 */
export async function trackSystemActivity(
  prisma: Db,
  store: SystemActivityStore,
  response: { data: unknown; headers: Record<string, unknown> },
  logger: JobLogger,
) {
  // Taken after the response: a poll that itself refreshes ESI's cache gets a
  // Last-Modified later than any time taken before the request.
  const observedAt = observedAtFromLastModified(
    response.headers["last-modified"],
    new Date(),
  );
  const snapshot = parseSystemActivity(store, response.data, observedAt, "esi");
  if (snapshot === null || snapshot.systemIds.length === 0) {
    // A failed response, not a silent New Eden: retry.
    throw new Error(`ESI returned no ${store.archive}`);
  }
  const recorded = await recordEsiSystemActivity(prisma, store, snapshot);

  const everef = await importEveRefSystemActivity(
    prisma,
    store,
    Date.now() + EVEREF_BUDGET_MINUTES * 60_000,
  );

  const stats = {
    observedAt: observedAt.toISOString(),
    recorded,
    systems: snapshot.systemIds.length,
    everef,
  };
  logger.info(`${store.archive} run done`, stats);
  return { stats };
}
