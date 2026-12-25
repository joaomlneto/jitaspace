import type { Db } from "../../../db";
import type { BackfillChangeLogPayload } from "../../../helpers/backfillChangeLog.ts";
import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { backfillChangeLog } from "../../../helpers/backfillChangeLog.ts";
import { applyReading } from "../../../helpers/changeLog.ts";
import {
  createMissingTypes,
  loadLatestMarketPrices,
  marketPriceRows,
  readMarketPrices,
  samePrices,
} from "../../../helpers/marketPrices.ts";

const ID = "backfill-everef-market-prices";

export type BackfillEveRefMarketPricesPayload = BackfillChangeLogPayload;

/** One reading's rows as a single statement of arrays. */
export const insertMarketPrices = (
  db: Db,
  rows: ReturnType<typeof marketPriceRows>,
) => db.$executeRaw`
  INSERT INTO "MarketPrice"
    ("validFrom", "typeId", "adjustedPrice", "averagePrice", "isDeleted")
  SELECT ${rows[0]?.validFrom}::timestamptz AT TIME ZONE 'UTC', *
  FROM unnest(
    ${rows.map((row) => row.typeId)}::int[],
    ${rows.map((row) => row.adjustedPrice)}::float8[],
    ${rows.map((row) => row.averagePrice)}::float8[],
    ${rows.map((row) => row.isDeleted)}::bool[]
  )
  ON CONFLICT DO NOTHING`;

/**
 * Deletes each type's row at `boundary`, the first poll, that repeats the
 * type's last row before it, the replay's: the earlier row already holds
 * those prices. Returns how many. Running it again deletes nothing more.
 */
export const stitchMarketPrices = (db: Db, boundary: Date) => db.$executeRaw`
  DELETE FROM "MarketPrice" AS polled
  USING (
    SELECT DISTINCT ON ("typeId")
      "typeId", "adjustedPrice", "averagePrice", "isDeleted"
    FROM "MarketPrice"
    WHERE "validFrom" < ${boundary}::timestamptz AT TIME ZONE 'UTC'
    ORDER BY "typeId", "validFrom" DESC
  ) AS replayed
  WHERE polled."validFrom" = ${boundary}::timestamptz AT TIME ZONE 'UTC'
    AND polled."typeId" = replayed."typeId"
    AND polled."isDeleted" = replayed."isDeleted"
    AND polled."adjustedPrice" IS NOT DISTINCT FROM replayed."adjustedPrice"
    AND polled."averagePrice" IS NOT DISTINCT FROM replayed."averagePrice"`;

/**
 * Fills MarketPrice from EVE Ref's archive of GET /markets/prices
 * (https://data.everef.net/markets-prices/history/, from 2025-06-18): every
 * reading up to the first poll, stored as the hourly `esi-track-market-prices`
 * would have. See backfillChangeLog.
 *
 * A one-off, triggered by hand, best after the hourly job's first run.
 */
export const backfillEveRefMarketPrices =
  defineJob<BackfillEveRefMarketPricesPayload>({
    id: ID,
    name: "Backfill market prices from EVE Ref",
    trigger: { type: "event" },
    concurrencyLimit: 1,
    retries: 3,
    maxDurationSeconds: 3600,
    // A yearly tarball is read entry by entry: ~1 MB of JSON per reading.
    machine: "medium-1x",
    description:
      "Import EVE Ref's archive of ESI's adjusted and average prices (mid-2025 onwards), up to the first hourly poll",
    handler: (ctx) =>
      backfillChangeLog(
        {
          jobId: ID,
          label: "Market prices",
          archive: "markets-prices",
          firstRowAt: async () =>
            (await prisma.marketPrice.aggregate({ _min: { validFrom: true } }))
              ._min.validFrom,
          read: readMarketPrices,
          loadLatest: async (before) =>
            (await loadLatestMarketPrices(prisma, before)).latest,
          store: async (latest, reading, validFrom) => {
            const placeholderTypes = await createMissingTypes(
              prisma,
              latest,
              reading,
            );
            const rows = marketPriceRows(
              applyReading(latest, reading, samePrices),
              validFrom,
            );
            return {
              rows:
                rows.length > 0 ? await insertMarketPrices(prisma, rows) : 0,
              placeholderTypes,
            };
          },
          stitch: (boundary) => stitchMarketPrices(prisma, boundary),
        },
        ctx,
      ),
  });
