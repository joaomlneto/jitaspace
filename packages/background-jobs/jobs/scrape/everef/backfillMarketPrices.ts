import { createHash } from "node:crypto";

import type { Db } from "../../../db";
import type { LatestRows } from "../../../helpers/changeLog.ts";
import type { EveRefHistoryPart } from "../../../helpers/everef.ts";
import type { MarketPriceValues } from "../../../helpers/marketPrices.ts";
import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { applyReading } from "../../../helpers/changeLog.ts";
import {
  eachTarXzFile,
  EVEREF_ARCHIVE_REQUESTS,
  fetchEveRef,
  fetchEveRefIndex,
  listEveRefHistory,
  parseJsonOrNull,
  PATIENT_EVEREF_REQUESTS,
  readBz2,
  snapshotTimeFromName,
} from "../../../helpers/everef.ts";
import {
  createMissingTypes,
  loadLatestMarketPrices,
  marketPriceRows,
  readMarketPrices,
  samePrices,
} from "../../../helpers/marketPrices.ts";

const ID = "backfill-everef-market-prices";

const DEFAULT_BUDGET_MINUTES = 45;

export interface BackfillEveRefMarketPricesPayload {
  /**
   * Minutes of work per run. When it runs out the job triggers itself to
   * carry on, so a run never nears its time limit. Checked between parts of
   * the archive, so every run gets through at least one. Default 45.
   */
  budgetMinutes?: number;
  /**
   * Carry on after this part of EVE Ref's archive: a year ("2025") or a day
   * ("2026-12-10"). Set by the run that triggers the next.
   */
  after?: string;
  /**
   * Where the replay stops: the earliest MarketPrice row when the chain
   * began, that is the first poll, or null if the table was empty. Set by the
   * chain's first run, which does nothing else, so a retried run never
   * mistakes rows it stored itself for the polls'.
   */
  before?: string | null;
}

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

/** Replays EVE Ref's readings, oldest first, up to `boundary`. */
class Replay {
  readonly stats = {
    readings: 0,
    /** Readings identical to the one before, so not read. */
    repeats: 0,
    /** Files holding an error, or an empty list, instead of a reading. */
    archivedErrors: 0,
    rows: 0,
    placeholderTypes: 0,
  };
  /** Each type's latest row, loaded before the run's first reading. */
  private latest: LatestRows<number, MarketPriceValues> | null = null;
  /** The time of the last reading taken. */
  lastAt: Date | null = null;
  /** The etag or hash of the last reading applied. */
  private lastId: string | null = null;

  constructor(private readonly boundary: Date | null) {}

  /**
   * Applies a reading, unless it repeats the last one applied: what changed
   * since the latest stored rows before it. False once readings reach the
   * boundary, which is not applied.
   */
  async take(fetchedAt: Date, id: string, read: () => Promise<Buffer>) {
    if (this.boundary !== null && fetchedAt >= this.boundary) return false;
    if (this.lastAt !== null && fetchedAt <= this.lastAt) {
      throw new Error(`EVE Ref: ${fetchedAt.toISOString()} out of order`);
    }
    this.lastAt = fetchedAt;
    this.stats.readings++;
    if (id === this.lastId) {
      this.stats.repeats++;
      return true;
    }
    const reading = readMarketPrices(parseJsonOrNull(await read()));
    if (reading === null) {
      this.stats.archivedErrors++;
      return true;
    }
    this.lastId = id;
    // Rows stored at or after this reading are a retried run's own, and are
    // stored again as they were.
    this.latest ??= (await loadLatestMarketPrices(prisma, fetchedAt)).latest;
    this.stats.placeholderTypes += await createMissingTypes(
      prisma,
      this.latest,
      reading,
    );
    const rows = marketPriceRows(
      applyReading(this.latest, reading, samePrices),
      fetchedAt,
    );
    if (rows.length > 0) {
      this.stats.rows += await insertMarketPrices(prisma, rows);
    }
    return true;
  }

  /** A yearly tarball; false if it reached the boundary. */
  async year(part: EveRefHistoryPart) {
    let open = true;
    await fetchEveRef(part.url, EVEREF_ARCHIVE_REQUESTS, (response) => {
      // A download that drops part-way starts over: skip what was taken.
      const taken = this.lastAt;
      return eachTarXzFile(response, (name) => {
        const fetchedAt = snapshotTimeFromName(name);
        if (
          !open ||
          fetchedAt === null ||
          (taken !== null && fetchedAt <= taken)
        ) {
          return null;
        }
        return async (content) => {
          const hash = createHash("sha256").update(content).digest("hex");
          open = await this.take(fetchedAt, hash, () =>
            Promise.resolve(content),
          );
        };
      });
    });
    return open;
  }

  /** A day's hourly files; false if it reached the boundary. */
  async day(part: EveRefHistoryPart) {
    const index = await fetchEveRefIndex(part.url, PATIENT_EVEREF_REQUESTS);
    const files = (index.files ?? [])
      .flatMap((file) => {
        const fetchedAt = snapshotTimeFromName(file.name);
        return fetchedAt && file.name.endsWith(".json.bz2")
          ? [{ fetchedAt, id: file.etag ?? file.url, url: file.url }]
          : [];
      })
      .sort((a, b) => +a.fetchedAt - +b.fetchedAt);
    for (const file of files) {
      const open = await this.take(file.fetchedAt, file.id, () =>
        fetchEveRef(file.url, PATIENT_EVEREF_REQUESTS, readBz2),
      ); // NOSONAR: one request at a time, in order
      if (!open) return false;
    }
    return true;
  }
}

/**
 * Fills MarketPrice from EVE Ref's archive of GET /markets/prices
 * (https://data.everef.net/markets-prices/history/, from 2025-06-18): every
 * reading, oldest first, stored as the hourly `esi-track-market-prices`
 * would have.
 *
 * A one-off, triggered by hand, best after the hourly job's first run. Its
 * first run fixes the boundary: the earliest row stored, which is that first
 * poll. Each run then replays a budget's worth of the archive's parts and
 * triggers the next after the last part it finished. The replay stops short
 * of the boundary, and the last run deletes the polled rows there that repeat
 * the replay's last ones (see stitchMarketPrices). On an empty table it
 * replays everything and stitches nothing.
 *
 * A retried run replays its parts again: each reading is compared with the
 * rows stored before it, and a row already stored is left alone.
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
    handler: async (ctx) => {
      const { payload } = ctx;
      if (payload.before === undefined) {
        const { _min } = await prisma.marketPrice.aggregate({
          _min: { validFrom: true },
        });
        const before = _min.validFrom?.toISOString() ?? null;
        ctx.logger.info("Market prices backfill: boundary fixed", { before });
        await ctx.send(ID, { ...payload, before });
        return { before };
      }

      const budgetMinutes = payload.budgetMinutes ?? DEFAULT_BUDGET_MINUTES;
      const deadline = Date.now() + budgetMinutes * 60_000;
      const boundary =
        payload.before === null ? null : new Date(payload.before);
      const { after } = payload;
      const parts = await listEveRefHistory("markets-prices");
      const pending = after ? parts.filter((part) => part.key > after) : parts;

      const replay = new Replay(boundary);
      let done = after;
      let finished = 0;
      let reachedBoundary = false;
      for (const part of pending) {
        if (finished > 0 && Date.now() >= deadline) break;
        // One part at a time: EVE Ref answers bursts with 429s.
        const open =
          part.kind === "year"
            ? await replay.year(part) // NOSONAR
            : await replay.day(part); // NOSONAR
        done = part.key;
        finished++;
        if (!open) {
          reachedBoundary = true;
          break;
        }
      }
      const remaining = reachedBoundary ? 0 : pending.length - finished;

      let stitched = 0;
      if (remaining > 0) {
        await ctx.send(ID, { ...payload, after: done });
      } else if (boundary !== null) {
        stitched = await stitchMarketPrices(prisma, boundary);
      }

      const result = {
        ...replay.stats,
        before: payload.before,
        after: done,
        remaining,
        stitched,
      };
      if (result.placeholderTypes > 0) {
        ctx.logger.warn("Market prices: created placeholder types", result);
      }
      ctx.logger.info("Market prices backfill run done", result);
      return result;
    },
  });
