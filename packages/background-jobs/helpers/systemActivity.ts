/**
 * Hourly per-system counts: ESI's GET /universe/system_jumps and
 * /universe/system_kills. Each response counts the hour ending at its
 * Last-Modified and lists only the systems with something to count.
 *
 * ESI is polled for new readings. The history before the polls began comes
 * once from EVE Ref's archive of the same endpoints
 * (https://data.everef.net/system-jumps/history/ and system-kills): a .tar.xz
 * per past year, then a directory of hourly files per day.
 *
 * Each row points at its SolarSystem. A system the database does not hold yet
 * (ESI can list a new one before the SDE ingest adds it) is left out of the
 * reading, and counted, rather than failing the whole of it.
 */
import { Readable } from "node:stream";
import type { ReadableStream as NodeWebReadableStream } from "node:stream/web";
import type * as z from "zod";
import tar from "tar-stream";
import * as xz from "xz-decompress";

import type { Db } from "@jitaspace/db";

import {
  bunzip2,
  EVEREF_ARCHIVE_REQUESTS,
  fetchEveRef,
  fetchEveRefIndex,
  PATIENT_EVEREF_REQUESTS,
  readBz2,
  snapshotTimeFromName,
} from "./everef.ts";

// The package is CommonJS with exports Node cannot name statically, so under
// native ESM they arrive on `default` instead.
const { XzReadableStream } = ("default" in xz ? xz.default : xz) as typeof xz;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** Readings per transaction while reading a yearly tarball. */
const ARCHIVE_FLUSH_EVERY = 50;

/** A system's counts over the hour ending at `observedAt`. */
export interface SystemActivityRow {
  observedAt: Date;
  solarSystemId: number;
}

/** A stored reading, as much of it as tells it from another hour's. */
export interface SystemActivityReading {
  observedAt: Date;
  /** Systems it listed. */
  systems: number;
  /** The sum of all its counts. */
  total: number;
}

/** The transaction client `$transaction` hands its callback. */
export type SystemActivityTx = Parameters<Parameters<Db["$transaction"]>[0]>[0];

/** What sets one of the two endpoints apart. */
export interface SystemActivityStore<Row extends SystemActivityRow> {
  /** EVE Ref's directory, and the prefix of its file names. */
  archive: string;
  /**
   * A response's rows, or null when it is not a response ESI sends: EVE Ref
   * archived the occasional ESI error or proxy page instead.
   */
  read(response: unknown, observedAt: Date): Row[] | null;
  /** The sum of a row's counts. */
  total(row: Row): number;
  /** Stores a reading's rows; a row already stored is left alone. */
  insert(db: Db, rows: Row[]): Promise<{ count: number }>;
  /** The stored readings observed after `after`, up to `upTo`. */
  readings(db: Db, after: Date, upTo: Date): Promise<SystemActivityReading[]>;
}

/**
 * The backfill's `insert`, inside its transaction: a reading's rows, a row
 * already stored left alone. Raw SQL is several times faster than createMany
 * over the archive's tens of thousands of readings.
 */
export type SystemActivityBulkInsert<Row extends SystemActivityRow> = (
  tx: SystemActivityTx,
  rows: Row[],
) => Promise<number>;

/**
 * `SystemActivityStore.read` for an endpoint: validates a response with the
 * endpoint's generated schema, then makes a row of each entry.
 */
export const readSystemActivity =
  <Entry, Row extends SystemActivityRow>(
    schema: z.ZodType<Entry[]>,
    row: (entry: Entry, observedAt: Date) => Row,
  ) =>
  (response: unknown, observedAt: Date): Row[] | null => {
    const parsed = schema.safeParse(response);
    return parsed.success
      ? parsed.data.map((entry) => row(entry, observedAt))
      : null;
  };

/**
 * Every solar system id a row may point at: the whole table, the systems
 * CCP has removed (soft-deleted) included.
 */
export const loadSolarSystemIds = async (db: Db): Promise<Set<number>> =>
  new Set(
    (await db.solarSystem.findMany({ select: { solarSystemId: true } })).map(
      ({ solarSystemId }) => solarSystemId,
    ),
  );

/**
 * A reading's rows split into those of the systems in `known` and the ids of
 * the rest. ESI lists a system once per reading, so an id is one row.
 */
export function keepKnownSystems<Row extends SystemActivityRow>(
  rows: Row[],
  known: ReadonlySet<number>,
) {
  const kept: Row[] = [];
  const unknown: number[] = [];
  for (const row of rows) {
    if (known.has(row.solarSystemId)) kept.push(row);
    else unknown.push(row.solarSystemId);
  }
  return { kept, unknown };
}

const fingerprint = (systems: number, total: number) => `${systems}/${total}`;

const parseJson = (json: Buffer): unknown => {
  try {
    return JSON.parse(json.toString("utf8"));
  } catch {
    return null;
  }
};

/**
 * The readings held over a stretch of time, to tell which EVE Ref files add
 * nothing. ESI caches these endpoints for an hour, so a file EVE Ref fetched
 * at T holds the reading whose Last-Modified falls in the hour up to T, and a
 * poll, or another file fetched in the same hour, may have stored it already.
 * Two hours' readings never list the same systems with the same totals.
 */
class HeldReadings {
  private readonly times = new Set<number>();
  private readonly byFingerprint = new Map<string, number[]>();

  constructor(readings: SystemActivityReading[]) {
    for (const { observedAt, systems, total } of readings) {
      this.add(observedAt, fingerprint(systems, total));
    }
  }

  /** A reading is stored at exactly this time: a file imported before. */
  has(fetchedAt: Date) {
    return this.times.has(+fetchedAt);
  }

  /** The same reading is stored from the hour up to `fetchedAt`. */
  holds(fetchedAt: Date, print: string) {
    const at = +fetchedAt;
    return (this.byFingerprint.get(print) ?? []).some(
      (stored) => stored > at - HOUR_MS && stored <= at,
    );
  }

  add(observedAt: Date, print: string) {
    this.times.add(+observedAt);
    const times = this.byFingerprint.get(print);
    if (times) times.push(+observedAt);
    else this.byFingerprint.set(print, [+observedAt]);
  }
}

interface ArchivePart {
  kind: "archive";
  /** The year, e.g. "2019": sorts before that year's days. */
  key: string;
  url: string;
}

interface DayPart {
  kind: "day";
  /** The day, e.g. "2026-12-10". */
  key: string;
  /** UTC midnight. */
  day: Date;
  /** Its index.json. */
  url: string;
}

type Part = ArchivePart | DayPart;

/**
 * The archive's parts, oldest first: the yearly tarballs, then the day
 * directories. A part's `key` sorts the same way.
 */
async function listParts(archive: string): Promise<Part[]> {
  const root = await fetchEveRefIndex(
    `https://data.everef.net/${archive}/history/index.json`,
    PATIENT_EVEREF_REQUESTS,
  );

  const parts: Part[] = (root.files ?? []).flatMap((file) => {
    const year = /-(\d{4})\.tar\.xz$/.exec(file.name)?.[1];
    return year ? [{ kind: "archive" as const, key: year, url: file.url }] : [];
  });

  for (const year of root.directories ?? []) {
    const index = await fetchEveRefIndex(
      year.index_url,
      PATIENT_EVEREF_REQUESTS,
    ); // NOSONAR: one request at a time
    for (const dir of index.directories ?? []) {
      const day = new Date(`${dir.name}T00:00:00Z`);
      if (!Number.isNaN(+day)) {
        parts.push({ kind: "day", key: dir.name, day, url: dir.index_url });
      }
    }
  }

  return parts.sort((a, b) => (a.key < b.key ? -1 : +(a.key > b.key)));
}

export interface SystemActivityImportStats {
  /** Readings stored. */
  imported: number;
  /** Readings skipped because a poll or another file had stored them. */
  alreadyHeld: number;
  /** Files holding an error, or an empty list, instead of a reading. */
  archivedErrors: number;
  /** Rows left out because the database holds no such solar system. */
  skippedRows: number;
  /** The solar system ids of those rows. */
  unknownSystemIds: number[];
  /**
   * The last part stored in full, oldest first: a year ("2019") or a day
   * ("2026-12-10"). The next run carries on after it.
   */
  after: string | undefined;
  /** Parts not finished when the budget ran out. */
  remaining: number;
}

/** Imports from EVE Ref until `deadline`; see importEveRefSystemActivity. */
class Import<Row extends SystemActivityRow> {
  readonly stats = { imported: 0, alreadyHeld: 0, archivedErrors: 0 };
  readonly unknown = { rows: 0, ids: new Set<number>() };

  constructor(
    private readonly prisma: Db,
    private readonly store: SystemActivityStore<Row>,
    private readonly bulkInsert: SystemActivityBulkInsert<Row>,
    private readonly known: ReadonlySet<number>,
    private readonly deadline: number,
  ) {}

  private get outOfTime() {
    return Date.now() > this.deadline;
  }

  private async heldBetween(from: number, to: number) {
    return new HeldReadings(
      await this.store.readings(
        this.prisma,
        new Date(from - HOUR_MS),
        new Date(to),
      ),
    );
  }

  /** A file's rows to store, or null if it adds nothing. */
  private take(held: HeldReadings, json: Buffer, fetchedAt: Date) {
    const rows = this.store.read(parseJson(json), fetchedAt);
    if (rows === null || rows.length === 0) {
      this.stats.archivedErrors++;
      return null;
    }
    // Before the fingerprint: a poll stores only the known systems, too.
    const { kept, unknown } = keepKnownSystems(rows, this.known);
    this.unknown.rows += unknown.length;
    for (const id of unknown) this.unknown.ids.add(id);
    if (kept.length === 0) return null;
    const total = kept.reduce((sum, row) => sum + this.store.total(row), 0);
    const print = fingerprint(kept.length, total);
    if (held.holds(fetchedAt, print)) {
      this.stats.alreadyHeld++;
      return null;
    }
    held.add(fetchedAt, print);
    return kept;
  }

  private async storeReadings(readings: Row[][]) {
    if (readings.length === 0) return;
    await this.prisma.$transaction(
      async (tx) => {
        for (const rows of readings) {
          await this.bulkInsert(tx, rows); // NOSONAR: one transaction, in order
        }
      },
      { timeout: 300_000, maxWait: 60_000 },
    );
    this.stats.imported += readings.length;
  }

  /** A day's hourly files; true if it got through all of them. */
  async day(part: DayPart) {
    const index = await fetchEveRefIndex(part.url, PATIENT_EVEREF_REQUESTS);
    const files = (index.files ?? [])
      .flatMap((file) => {
        const fetchedAt = snapshotTimeFromName(file.name);
        return fetchedAt && file.name.endsWith(".json.bz2")
          ? [{ fetchedAt, url: file.url }]
          : [];
      })
      .sort((a, b) => +a.fetchedAt - +b.fetchedAt);

    const held = await this.heldBetween(+part.day, +part.day + DAY_MS);
    for (const file of files) {
      if (held.has(file.fetchedAt)) continue;
      if (this.outOfTime) return false;
      const json = await fetchEveRef(
        file.url,
        PATIENT_EVEREF_REQUESTS,
        readBz2,
      ); // NOSONAR: one request at a time
      const rows = this.take(held, json, file.fetchedAt);
      if (rows) await this.storeReadings([rows]); // NOSONAR: in order
    }
    return true;
  }

  /**
   * A yearly tarball; true if it got through all of it. A run that stops
   * part-way keeps what it stored, and the next one skips those readings.
   */
  async archive(part: ArchivePart) {
    const year = Number(part.key);
    const held = await this.heldBetween(
      Date.UTC(year, 0, 1),
      Date.UTC(year + 1, 0, 1),
    );
    const progress = { complete: true };

    await fetchEveRef(part.url, EVEREF_ARCHIVE_REQUESTS, async (response) => {
      if (response.body === null) throw new Error("EVE Ref: empty body");
      const source = Readable.fromWeb(
        new XzReadableStream(
          response.body,
        ) as unknown as NodeWebReadableStream<Uint8Array>,
      );
      const extract = tar.extract();
      let batch: Row[][] = [];
      const flush = async () => {
        await this.storeReadings(batch);
        batch = [];
      };

      const read = async (name: string, content: Buffer, fetchedAt: Date) => {
        const json = name.endsWith(".bz2")
          ? await bunzip2(Readable.from([content]))
          : content;
        const rows = this.take(held, json, fetchedAt);
        if (!rows) return;
        batch.push(rows);
        if (batch.length >= ARCHIVE_FLUSH_EVERY) await flush();
      };

      await new Promise<void>((resolve, reject) => {
        source.on("error", reject);
        extract.on("error", reject);
        extract.on("entry", (header, stream, next) => {
          const fetchedAt = snapshotTimeFromName(header.name);
          const skip =
            header.type !== "file" || fetchedAt === null || held.has(fetchedAt);
          if (!skip && this.outOfTime) progress.complete = false;
          if (skip || !progress.complete) {
            stream.on("end", () => next());
            stream.resume();
            return;
          }
          const chunks: Buffer[] = [];
          stream.on("data", (chunk: Buffer) => chunks.push(chunk));
          stream.on("error", reject);
          stream.on("end", () => {
            read(header.name, Buffer.concat(chunks), fetchedAt).then(
              () => next(),
              reject,
            );
          });
        });
        extract.on("finish", resolve);
        source.pipe(extract);
      });
      await flush();
    });

    return progress.complete;
  }
}

/**
 * Imports EVE Ref's archive, oldest part first, from the part after `after`
 * (from the start when it is undefined) until `deadline`. The stats' `after`
 * is where the next run carries on.
 *
 * A run that repeats a part, as a retry does, stores nothing twice: a reading
 * already held is skipped, and rows are inserted with ON CONFLICT DO NOTHING.
 * Readings are stored with `bulkInsert`.
 */
export async function importEveRefSystemActivity<Row extends SystemActivityRow>(
  prisma: Db,
  store: SystemActivityStore<Row>,
  bulkInsert: SystemActivityBulkInsert<Row>,
  deadline: number,
  after?: string,
): Promise<SystemActivityImportStats> {
  const parts = await listParts(store.archive);
  const pending = after ? parts.filter((part) => part.key > after) : parts;
  const known = await loadSolarSystemIds(prisma);

  const run = new Import(prisma, store, bulkInsert, known, deadline);
  let done = after;
  let finished = 0;
  for (const part of pending) {
    if (Date.now() > deadline) break;
    // One part at a time: EVE Ref answers bursts with 429s.
    const complete =
      part.kind === "archive"
        ? await run.archive(part) // NOSONAR
        : await run.day(part); // NOSONAR
    if (!complete) break;
    done = part.key;
    finished++;
  }
  return {
    ...run.stats,
    skippedRows: run.unknown.rows,
    unknownSystemIds: [...run.unknown.ids].sort((a, b) => a - b),
    after: done,
    remaining: pending.length - finished,
  };
}
