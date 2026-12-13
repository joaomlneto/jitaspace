import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import {
  fetchMarketHistoryFile,
  listMarketHistoryFiles,
  loadImportedMarketHistoryFiles,
  storeMarketHistoryFile,
} from "../../../helpers/everefMarketHistory.ts";

const DEFAULT_BUDGET_MINUTES = 45;

export interface BackfillEveRefMarketHistoryPayload {
  /**
   * Minutes of work per run. When it runs out the job triggers itself to
   * carry on, so a run never nears its time limit. Default 45.
   */
  budgetMinutes?: number;
}

/**
 * Fills MarketHistory from EVE Ref's archive of GET
 * /markets/{region_id}/history: imports every daily file it has not imported,
 * and again every file EVE Ref has since rewritten, newest first.
 *
 * A one-off, triggered by hand: about 8,400 files and 350 million rows back to
 * 2003, taken a budget's worth per run, each run triggering the next until no
 * file is left. Running it again later imports only the files that are new or
 * whose etag changed.
 */
export const backfillEveRefMarketHistory =
  defineJob<BackfillEveRefMarketHistoryPayload>({
    id: "backfill-everef-market-history",
    name: "Backfill market history from EVE Ref",
    trigger: { type: "event" },
    concurrencyLimit: 1,
    retries: 3,
    maxDurationSeconds: 3600,
    machine: "medium-1x",
    description:
      "Import EVE Ref's daily market history files (2003 onwards) that are new or have changed",
    handler: async (ctx) => {
      const budgetMinutes = ctx.payload.budgetMinutes ?? DEFAULT_BUDGET_MINUTES;
      const deadline = Date.now() + budgetMinutes * 60_000;

      const files = await listMarketHistoryFiles();
      const imported = await loadImportedMarketHistoryFiles(prisma);
      const pending = files.filter(
        (file) => imported.get(file.url) !== file.etag,
      );

      let done = 0;
      let rows = 0;
      let written = 0;
      for (const file of pending) {
        if (Date.now() > deadline) break;
        // One file at a time: EVE Ref answers bursts with 429s.
        const parsed = await fetchMarketHistoryFile(file); // NOSONAR
        written += await storeMarketHistoryFile(prisma, file, parsed); // NOSONAR
        rows += parsed.typeIds.length;
        done++;
      }

      const result = {
        files: files.length,
        imported: done,
        remaining: pending.length - done,
        rows,
        written,
      };
      ctx.logger.info("Market history backfill run done", result);
      if (result.remaining > 0) {
        await ctx.send("backfill-everef-market-history", ctx.payload);
      }
      return result;
    },
  });
