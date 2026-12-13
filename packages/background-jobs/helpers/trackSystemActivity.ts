import type { Db } from "@jitaspace/db";

import type { JobContext, JobLogger } from "../core";
import type {
  SystemActivityBulkInsert,
  SystemActivityRow,
  SystemActivityStore,
} from "./systemActivity.ts";
import { observedAtFromLastModified } from "./planInsurancePriceUpdates.ts";
import {
  importEveRefSystemActivity,
  keepKnownSystems,
  loadSolarSystemIds,
} from "./systemActivity.ts";

/** A hung ESI request fails fast, so a retry runs well before the next poll. */
export const ESI_TIMEOUT_MS = 30_000;

const DEFAULT_BUDGET_MINUTES = 45;

/**
 * One run of a system-activity job: stores ESI's current reading, less the
 * systems the database does not hold yet.
 */
export async function trackSystemActivity<Row extends SystemActivityRow>(
  prisma: Db,
  store: SystemActivityStore<Row>,
  response: { data: unknown; headers: Record<string, unknown> },
  logger: JobLogger,
) {
  // Taken after the response: a poll that itself refreshes ESI's cache gets a
  // Last-Modified later than any time taken before the request.
  const observedAt = observedAtFromLastModified(
    response.headers["last-modified"],
    new Date(),
  );
  const rows = store.read(response.data, observedAt);
  if (rows === null || rows.length === 0) {
    // A failed response, not a silent New Eden: retry.
    throw new Error(`ESI returned no ${store.archive}`);
  }
  const { kept, unknown } = keepKnownSystems(
    rows,
    await loadSolarSystemIds(prisma),
  );
  if (unknown.length > 0) {
    logger.warn(`${store.archive}: skipped systems the database lacks`, {
      unknownSystemIds: unknown,
    });
  }
  // A second poll in the same cache window stores nothing.
  const { count } = await store.insert(prisma, kept);

  const stats = {
    observedAt: observedAt.toISOString(),
    systems: rows.length,
    stored: count,
    skipped: unknown.length,
  };
  logger.info(`${store.archive} run done`, stats);
  return { stats };
}

export interface BackfillSystemActivityPayload {
  /**
   * Minutes of work per run. When it runs out the job triggers itself to
   * carry on, so a run never nears its time limit. Default 45.
   */
  budgetMinutes?: number;
  /**
   * Carry on after this part of EVE Ref's archive: a year ("2019") or a day
   * ("2026-12-10"). Set by the run that triggers the next; leave it out to
   * start from the oldest part.
   */
  after?: string;
}

/**
 * One run of a one-off EVE Ref backfill job: imports for a budget's worth of
 * time, then triggers `jobId` again, after the last part it stored in full,
 * until the archive is in.
 */
export async function backfillSystemActivity<Row extends SystemActivityRow>(
  prisma: Db,
  store: SystemActivityStore<Row>,
  bulkInsert: SystemActivityBulkInsert<Row>,
  ctx: JobContext<BackfillSystemActivityPayload>,
  jobId: string,
) {
  const budgetMinutes = ctx.payload.budgetMinutes ?? DEFAULT_BUDGET_MINUTES;
  const stats = await importEveRefSystemActivity(
    prisma,
    store,
    bulkInsert,
    Date.now() + budgetMinutes * 60_000,
    ctx.payload.after,
  );
  if (stats.skippedRows > 0) {
    ctx.logger.warn(`${store.archive}: skipped systems the database lacks`, {
      skippedRows: stats.skippedRows,
      unknownSystemIds: stats.unknownSystemIds,
    });
  }
  ctx.logger.info(`${store.archive} backfill run done`, { ...stats });
  if (stats.remaining > 0) {
    await ctx.send(jobId, { ...ctx.payload, after: stats.after });
  }
  return stats;
}
