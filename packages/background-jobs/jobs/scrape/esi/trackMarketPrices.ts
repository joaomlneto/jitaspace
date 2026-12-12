import {
  getMarketsPrices,
  getMarketsPricesQueryResponseSchema,
} from "@jitaspace/esi-client";

import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { defineChangeLog, trackChangeLog } from "../../../helpers/changeLog.ts";

/** A hung ESI request fails fast, so a retry runs well before the next poll. */
const ESI_TIMEOUT_MS = 30_000;

export const MARKET_PRICES = defineChangeLog({
  endpoint: "/markets/prices",
  archive: "markets-prices",
  table: "MarketPrice",
  schema: getMarketsPricesQueryResponseSchema,
  columns: { typeId: "int", adjustedPrice: "float8", averagePrice: "float8" },
  keys: ["typeId"],
  rows: (prices) =>
    prices.map((price) => ({
      typeId: price.type_id,
      adjustedPrice: price.adjusted_price,
      averagePrice: price.average_price,
    })),
});

export const trackMarketPrices = defineJob<Record<string, never>>({
  id: "esi-track-market-prices",
  name: "Track market prices from ESI",
  // ESI caches GET /markets/prices for an hour; the prices themselves change
  // about once a day.
  trigger: { type: "cron", cron: "TZ=UTC 35 * * * *" },
  singleton: true,
  maxDurationSeconds: 3600,
  // A year of EVE Ref's archive is held in memory while it is put in order.
  machine: "medium-1x",
  description:
    "Record each change to ESI's adjusted and average price per type, with the history from EVE Ref's archive",
  handler: (ctx) =>
    trackChangeLog(
      prisma,
      MARKET_PRICES,
      () =>
        getMarketsPrices(undefined, {
          signal: AbortSignal.timeout(ESI_TIMEOUT_MS),
        }),
      ctx.logger,
    ),
});
