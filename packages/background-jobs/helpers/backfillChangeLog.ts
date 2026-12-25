/**
 * The one-off, hand-triggered jobs that fill a change log (see changeLog.ts)
 * from EVE Ref's archive of the ESI endpoint its hourly job polls.
 */
import { createHash } from "node:crypto";

import type { JobContext } from "../core";
import type { LatestRows } from "./changeLog.ts";
import type { EveRefHistoryPart } from "./everef.ts";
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
} from "./everef.ts";

const DEFAULT_BUDGET_MINUTES = 45;

export interface BackfillChangeLogPayload {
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
   * Where the replay stops: the table's earliest row when the chain began,
   * that is the first poll, or null if the table was empty. Set by the
   * chain's first run, which does nothing else, so a retried run never
   * mistakes rows it stored itself for the polls'.
   */
  before?: string | null;
}

/** A change log to fill, and how. */
export interface ChangeLogBackfill<Key, Values> {
  /** The job, which triggers itself to carry on. */
  jobId: string;
  /** What it stores, for the logs: "Market prices". */
  label: string;
  /** EVE Ref's archive: "markets-prices". */
  archive: string;
  /** The time of the table's earliest row, or null if it is empty. */
  firstRowAt: () => Promise<Date | null>;
  /** A response's values by key, or null if it is not a complete reading. */
  read: (response: unknown) => Map<Key, Values> | null;
  /** Each key's latest row before `before`. */
  loadLatest: (before: Date) => Promise<LatestRows<Key, Values>>;
  /**
   * Stores what changed in `reading` since `latest`, which is updated to
   * match. A row already stored is left alone.
   */
  store: (
    latest: LatestRows<Key, Values>,
    reading: ReadonlyMap<Key, Values>,
    validFrom: Date,
  ) => Promise<{ rows: number; placeholderTypes: number }>;
  /**
   * Deletes each key's row at `boundary`, the first poll, that repeats the
   * key's last row before it, the replay's: the earlier row already holds
   * those values. Returns how many. Running it again deletes nothing more.
   */
  stitch: (boundary: Date) => Promise<number>;
}

/** Replays EVE Ref's readings, oldest first, up to `boundary`. */
class Replay<Key, Values> {
  readonly stats = {
    readings: 0,
    /** Readings identical to the one before, so not read. */
    repeats: 0,
    /** Files holding an error, or an empty list, instead of a reading. */
    archivedErrors: 0,
    rows: 0,
    placeholderTypes: 0,
  };
  /** Each key's latest row, loaded before the run's first reading. */
  private latest: LatestRows<Key, Values> | null = null;
  /** The time of the last reading taken. */
  lastAt: Date | null = null;
  /** The etag or hash of the last reading applied. */
  private lastId: string | null = null;

  constructor(
    private readonly log: ChangeLogBackfill<Key, Values>,
    private readonly boundary: Date | null,
  ) {}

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
    const reading = this.log.read(parseJsonOrNull(await read()));
    if (reading === null) {
      this.stats.archivedErrors++;
      return true;
    }
    this.lastId = id;
    // Rows stored at or after this reading are a retried run's own, and are
    // stored again as they were.
    this.latest ??= await this.log.loadLatest(fetchedAt);
    const stored = await this.log.store(this.latest, reading, fetchedAt);
    this.stats.rows += stored.rows;
    this.stats.placeholderTypes += stored.placeholderTypes;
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
 * One run of a backfill: every reading in EVE Ref's archive, oldest first,
 * stored as the hourly job would have.
 *
 * The chain's first run fixes the boundary: the earliest row stored, which is
 * the hourly job's first poll. Each run then replays a budget's worth of the
 * archive's parts and triggers the next after the last part it finished. The
 * replay stops short of the boundary, and the last run deletes the polled
 * rows there that repeat the replay's last ones. On an empty table it replays
 * everything and stitches nothing.
 *
 * A retried run replays its parts again: each reading is compared with the
 * rows stored before it, and a row already stored is left alone.
 */
export async function backfillChangeLog<Key, Values>(
  log: ChangeLogBackfill<Key, Values>,
  ctx: JobContext<BackfillChangeLogPayload>,
) {
  const { payload } = ctx;
  if (payload.before === undefined) {
    const before = (await log.firstRowAt())?.toISOString() ?? null;
    ctx.logger.info(`${log.label} backfill: boundary fixed`, { before });
    await ctx.send(log.jobId, { ...payload, before });
    return { before };
  }

  const budgetMinutes = payload.budgetMinutes ?? DEFAULT_BUDGET_MINUTES;
  const deadline = Date.now() + budgetMinutes * 60_000;
  const boundary = payload.before === null ? null : new Date(payload.before);
  const { after } = payload;
  const parts = await listEveRefHistory(log.archive);
  const pending = after ? parts.filter((part) => part.key > after) : parts;

  const replay = new Replay(log, boundary);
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
    await ctx.send(log.jobId, { ...payload, after: done });
  } else if (boundary !== null) {
    stitched = await log.stitch(boundary);
  }

  const result = {
    ...replay.stats,
    before: payload.before,
    after: done,
    remaining,
    stitched,
  };
  if (result.placeholderTypes > 0) {
    ctx.logger.warn(`${log.label}: created placeholder types`, result);
  }
  ctx.logger.info(`${log.label} backfill run done`, result);
  return result;
}
