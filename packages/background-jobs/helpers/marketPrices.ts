/**
 * ESI's GET /markets/prices, kept in MarketPrice as a change log (see
 * changeLog.ts): polled hourly by `esi-track-market-prices`, and replayed
 * once from EVE Ref's archive by `backfill-everef-market-prices`.
 */
import type { Db } from "@jitaspace/db";
import { getMarketsPricesQueryResponseSchema } from "@jitaspace/esi-client";

import type { Change, LatestRows } from "./changeLog.ts";
import { keysByValidFrom } from "./changeLog.ts";
import {
  createPlaceholderTypes,
  ensureStaticRows,
} from "./staticReferences.ts";

export interface MarketPriceValues {
  adjustedPrice: number | null;
  averagePrice: number | null;
}

export type MarketPriceChange = Change<number, MarketPriceValues>;

export const samePrices = (a: MarketPriceValues, b: MarketPriceValues) =>
  a.adjustedPrice === b.adjustedPrice && a.averagePrice === b.averagePrice;

/**
 * A response's prices by type id, or null when it is not one ESI sends (EVE
 * Ref archived the occasional error page) or lists no type: a failed
 * response, never every type delisted.
 */
export function readMarketPrices(
  response: unknown,
): Map<number, MarketPriceValues> | null {
  const parsed = getMarketsPricesQueryResponseSchema.safeParse(response);
  if (!parsed.success || parsed.data.length === 0) return null;
  return new Map(
    parsed.data.map((entry) => [
      entry.type_id,
      {
        adjustedPrice: entry.adjusted_price ?? null,
        averagePrice: entry.average_price ?? null,
      },
    ]),
  );
}

/**
 * Each type's latest row, of those before `before` if given, and the newest
 * `validFrom` among them (null for an empty table).
 */
export async function loadLatestMarketPrices(db: Db, before?: Date) {
  const where = before ? { validFrom: { lt: before } } : {};
  const groups = keysByValidFrom(
    (
      await db.marketPrice.groupBy({
        by: ["typeId"],
        where,
        _max: { validFrom: true },
      })
    ).map(({ typeId, _max }) => ({ key: typeId, validFrom: _max.validFrom })),
  );
  const rows =
    groups.length === 0
      ? []
      : await db.marketPrice.findMany({
          where: {
            OR: groups.map(({ validFrom, keys }) => ({
              validFrom,
              typeId: { in: keys },
            })),
          },
        });
  const latest: LatestRows<number, MarketPriceValues> = new Map(
    rows.map((row) => [
      row.typeId,
      row.isDeleted
        ? null
        : { adjustedPrice: row.adjustedPrice, averagePrice: row.averagePrice },
    ]),
  );
  return { latest, newest: groups[0]?.validFrom ?? null };
}

/**
 * Creates the types in `reading` that have no MarketPrice row yet and that the
 * database does not hold: ESI can list a type before the SDE ingest adds it.
 * They come from the SDE or, if it does not have them either, are
 * placeholders. Returns how many are placeholders.
 */
export async function createMissingTypes(
  latest: LatestRows<number, MarketPriceValues>,
  reading: ReadonlyMap<number, MarketPriceValues>,
) {
  const unlisted = await ensureStaticRows(
    "Type",
    [...reading.keys()].filter((typeId) => !latest.has(typeId)),
  );
  await createPlaceholderTypes(unlisted);
  return unlisted.size;
}

/** The rows of a reading's changes, as of `validFrom`. */
export const marketPriceRows = (
  changes: MarketPriceChange[],
  validFrom: Date,
) =>
  changes.map(({ key, values }) => ({
    typeId: key,
    validFrom,
    adjustedPrice: values?.adjustedPrice ?? null,
    averagePrice: values?.averagePrice ?? null,
    isDeleted: values === null,
  }));
