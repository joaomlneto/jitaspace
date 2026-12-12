import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import {
  fetchMarketHistoryFile,
  listMarketHistoryFiles,
  loadImportedMarketHistoryFiles,
  storeMarketHistoryFile,
} from "../../../helpers/everefMarketHistory.ts";

/** Minutes of work per run; the next run carries on. */
const BUDGET_MINUTES = 40;

/**
 * Keeps MarketHistory equal to EVE Ref's archive of GET
 * /markets/{region_id}/history: imports every daily file it has not imported,
 * and again every file EVE Ref has since rewritten, newest first.
 *
 * The first runs are the backfill: about 8,400 files and 350 million rows back
 * to 2003, taken a budget's worth per run. After that a run imports the few
 * files that changed. ESI itself is not polled: its history takes one request
 * per region and type, which is what EVE Ref already does.
 */
export const syncEveRefMarketHistory = defineJob({
  id: "everef-sync-market-history",
  name: "Sync market history from EVE Ref",
  trigger: { type: "cron", cron: "TZ=UTC 5 * * * *" },
  singleton: true,
  maxDurationSeconds: 3600,
  machine: "medium-1x",
  description:
    "Import EVE Ref's daily market history files (2003 onwards) that are new or have changed",
  handler: async (ctx) => {
    const deadline = Date.now() + BUDGET_MINUTES * 60_000;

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
    ctx.logger.info("Market history sync run done", result);
    return result;
  },
});
