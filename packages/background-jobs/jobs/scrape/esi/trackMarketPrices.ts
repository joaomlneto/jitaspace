import { getMarketsPrices } from "@jitaspace/esi-client";

import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { applyReading } from "../../../helpers/changeLog.ts";
import {
  createMissingTypes,
  loadLatestMarketPrices,
  marketPriceRows,
  readMarketPrices,
  samePrices,
} from "../../../helpers/marketPrices.ts";
import { observedAtFromLastModified } from "../../../helpers/planInsurancePriceUpdates.ts";
import { ESI_TIMEOUT_MS } from "../../../helpers/trackSystemActivity.ts";

export const trackMarketPrices = defineJob<Record<string, never>>({
  id: "esi-track-market-prices",
  name: "Track market prices from ESI",
  // ESI caches GET /markets/prices for an hour; the prices themselves change
  // every few days.
  trigger: { type: "cron", cron: "TZ=UTC 35 * * * *" },
  singleton: true,
  maxDurationSeconds: 300,
  description:
    "Record each change to ESI's adjusted and average price per type, and each type it stops listing",
  handler: async (ctx) => {
    const response = await getMarketsPrices(undefined, {
      signal: AbortSignal.timeout(ESI_TIMEOUT_MS),
    });
    // Taken after the response: a poll that itself refreshes ESI's cache gets
    // a Last-Modified later than any time taken before the request.
    const observedAt = observedAtFromLastModified(
      response.headers["last-modified"],
      new Date(),
    );
    const reading = readMarketPrices(response.data);
    if (reading === null) throw new Error("ESI returned no market prices");

    const { latest, newest } = await loadLatestMarketPrices(prisma);
    if (newest !== null && observedAt <= newest) {
      // A stale copy from ESI's cache, or a reading already stored.
      const stats = {
        observedAt: observedAt.toISOString(),
        newest: newest.toISOString(),
        stored: 0,
      };
      ctx.logger.info("Market prices: no newer reading", stats);
      return { stats };
    }

    const placeholderTypes = await createMissingTypes(prisma, latest, reading);
    const rows = marketPriceRows(
      applyReading(latest, reading, samePrices),
      observedAt,
    );
    const { count } = await prisma.marketPrice.createMany({
      data: rows,
      skipDuplicates: true,
    });

    const stats = {
      observedAt: observedAt.toISOString(),
      types: reading.size,
      stored: count,
      delisted: rows.filter((row) => row.isDeleted).length,
      placeholderTypes,
    };
    if (placeholderTypes > 0) {
      ctx.logger.warn("Market prices: created placeholder types", stats);
    }
    ctx.logger.info("Market prices run done", stats);
    return { stats };
  },
});
