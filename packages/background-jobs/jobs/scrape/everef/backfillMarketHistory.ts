import type { UnknownMarketHistoryIds } from "../../../helpers/everefMarketHistory.ts";
import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import {
  fetchMarketHistoryFile,
  keepKnownMarketHistory,
  listMarketHistoryFiles,
  loadMarketHistoryParents,
  storeMarketHistoryFile,
} from "../../../helpers/everefMarketHistory.ts";
import {
  createPlaceholderTypes,
  ensureStaticRows,
} from "../../../helpers/staticReferences.ts";

const ID = "backfill-everef-market-history";

const DEFAULT_BUDGET_MINUTES = 45;

export interface BackfillEveRefMarketHistoryPayload {
  /**
   * Minutes of work per run. When it runs out the job triggers itself to
   * carry on, so a run never nears its time limit. Default 45.
   */
  budgetMinutes?: number;
  /**
   * Carry on after this day ("2003-10-01"): the last one a run stored in full.
   * Set by the run that triggers the next; leave it out to start from 2003.
   */
  after?: string;
}

const sorted = (ids: Set<number>) => [...ids].sort((a, b) => a - b);

/**
 * Fills MarketHistory from EVE Ref's archive of GET
 * /markets/{region_id}/history: every daily file, oldest first.
 *
 * A one-off, triggered by hand: about 8,400 files and 350 million rows back to
 * 2003, taken a budget's worth per run, each run triggering the next with the
 * last day it stored until no file is left. A retried run stores its days
 * again, which adds nothing. A type the database does not hold is created from
 * the SDE or, if it does not have it either, as a placeholder, so its history
 * is kept; a line naming a region it does not hold is skipped. Both are logged.
 */
export const backfillEveRefMarketHistory =
  defineJob<BackfillEveRefMarketHistoryPayload>({
    id: ID,
    name: "Backfill market history from EVE Ref",
    trigger: { type: "event" },
    concurrencyLimit: 1,
    retries: 3,
    maxDurationSeconds: 3600,
    machine: "medium-1x",
    description:
      "Import EVE Ref's daily market history files (2003 onwards), oldest first",
    handler: async (ctx) => {
      const budgetMinutes = ctx.payload.budgetMinutes ?? DEFAULT_BUDGET_MINUTES;
      const deadline = Date.now() + budgetMinutes * 60_000;
      const { after } = ctx.payload;

      const files = await listMarketHistoryFiles();
      const pending = after ? files.filter((file) => file.date > after) : files;
      const parents = await loadMarketHistoryParents(prisma);
      const unknown: UnknownMarketHistoryIds = {
        typeIds: new Set(),
        regionIds: new Set(),
      };

      let done = after;
      let imported = 0;
      let rows = 0;
      let written = 0;
      let skipped = 0;
      let placeholderTypes = 0;
      for (const file of pending) {
        if (Date.now() > deadline) break;
        // One file at a time: EVE Ref answers bursts with 429s.
        const parsed = await fetchMarketHistoryFile(file); // NOSONAR
        const known = keepKnownMarketHistory(parsed, parents, unknown);
        // Types first: the rows point at them.
        const unlisted = await ensureStaticRows("Type", known.missingTypeIds); // NOSONAR
        await createPlaceholderTypes(unlisted); // NOSONAR
        placeholderTypes += unlisted.size;
        for (const typeId of known.missingTypeIds) parents.typeIds.add(typeId);
        written += await storeMarketHistoryFile(prisma, known.kept); // NOSONAR
        rows += parsed.typeIds.length;
        skipped += known.skipped;
        done = file.date;
        imported++;
      }

      const result = {
        files: files.length,
        imported,
        remaining: pending.length - imported,
        after: done,
        rows,
        written,
        skipped,
        placeholderTypes,
        unknownTypeIds: sorted(unknown.typeIds),
        unknownRegionIds: sorted(unknown.regionIds),
      };
      if (placeholderTypes > 0) {
        ctx.logger.warn("Market history: created types the database lacked", {
          placeholderTypes,
          unknownTypeIds: result.unknownTypeIds,
        });
      }
      if (skipped > 0) {
        ctx.logger.warn("Market history: skipped regions the database lacks", {
          skipped,
          unknownRegionIds: result.unknownRegionIds,
        });
      }
      ctx.logger.info("Market history backfill run done", result);
      if (result.remaining > 0) {
        await ctx.send(ID, { ...ctx.payload, after: done });
      }
      return result;
    },
  });
