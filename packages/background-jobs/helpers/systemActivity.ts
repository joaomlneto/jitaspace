/**
 * Hourly per-system counts: ESI's GET /universe/system_jumps and
 * /universe/system_kills. Each response counts the hour ending at its
 * Last-Modified and lists only the systems with something to count.
 *
 * ESI is polled for new readings. The history before the polls began comes
 * once from EVE Ref's archive of the same endpoints
 * (https://data.everef.net/system-jumps/history/ and system-kills): a .tar.xz
 * per past year, then a directory of hourly files per day.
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

/** A day's directory gets no more files this long after the day ended. */
const DAY_SETTLES_AFTER_MS = 2 * HOUR_MS;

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
  year: number;
  url: string;
  etag: string | null;
}

interface DayPart {
  kind: "day";
  /** UTC midnight. */
  day: Date;
  /** Its index.json, which is also what records the day as imported. */
  url: string;
}

/** The archive's parts, newest first: day directories, then yearly tarballs. */
async function listParts(archive: string) {
  const history = `https://data.everef.net/${archive}/history`;
  const root = await fetchEveRefIndex(
    `${history}/index.json`,
    PATIENT_EVEREF_REQUESTS,
  );

  const archives: ArchivePart[] = (root.files ?? []).flatMap((file) => {
    const year = Number(/-(\d{4})\.tar\.xz$/.exec(file.name)?.[1]);
    return Number.isInteger(year)
      ? [{ kind: "archive", year, url: file.url, etag: file.etag ?? null }]
      : [];
  });

  const days: DayPart[] = [];
  for (const year of root.directories ?? []) {
    const index = await fetchEveRefIndex(
      year.index_url,
      PATIENT_EVEREF_REQUESTS,
    ); // NOSONAR: one request at a time
    for (const dir of index.directories ?? []) {
      const day = new Date(`${dir.name}T00:00:00Z`);
      if (!Number.isNaN(+day))
        days.push({ kind: "day", day, url: dir.index_url });
    }
  }

  return {
    history,
    parts: [
      ...[...days].sort((a, b) => +b.day - +a.day),
      ...[...archives].sort((a, b) => b.year - a.year),
    ],
  };
}

export interface SystemActivityImportStats {
  /** Readings stored. */
  imported: number;
  /** Readings skipped because a poll or another file had stored them. */
  alreadyHeld: number;
  /** Files holding an error, or an empty list, instead of a reading. */
  archivedErrors: number;
  /** Parts not finished when the budget ran out. */
  remaining: number;
}

/** Imports from EVE Ref until `deadline`; see importEveRefSystemActivity. */
class Import<Row extends SystemActivityRow> {
  readonly stats = { imported: 0, alreadyHeld: 0, archivedErrors: 0 };

  constructor(
    private readonly prisma: Db,
    private readonly store: SystemActivityStore<Row>,
    private readonly bulkInsert: SystemActivityBulkInsert<Row>,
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
    const total = rows.reduce((sum, row) => sum + this.store.total(row), 0);
    const print = fingerprint(rows.length, total);
    if (held.holds(fetchedAt, print)) {
      this.stats.alreadyHeld++;
      return null;
    }
    held.add(fetchedAt, print);
    return rows;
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

  private markImported(part: ArchivePart | DayPart) {
    const etag = part.kind === "archive" ? part.etag : null;
    return this.prisma.eveRefArchiveImport.upsert({
      where: { url: part.url },
      create: { url: part.url, etag },
      update: { etag, importedAt: new Date() },
    });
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

    if (Date.now() >= +part.day + DAY_MS + DAY_SETTLES_AFTER_MS) {
      await this.markImported(part);
    }
    return true;
  }

  /**
   * A yearly tarball; true if it got through all of it. A run that stops
   * part-way keeps what it stored, and the next one skips those readings.
   */
  async archive(part: ArchivePart) {
    const from = Date.UTC(part.year, 0, 1);
    const held = await this.heldBetween(from, Date.UTC(part.year + 1, 0, 1));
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

    if (progress.complete) await this.markImported(part);
    return progress.complete;
  }
}

/**
 * Imports the parts of EVE Ref's archive not imported yet, newest first,
 * until `deadline`. A reading already held is not stored again, so a run
 * after the first ones only fills what the archive gained since. Readings are
 * stored with `bulkInsert`.
 */
export async function importEveRefSystemActivity<Row extends SystemActivityRow>(
  prisma: Db,
  store: SystemActivityStore<Row>,
  bulkInsert: SystemActivityBulkInsert<Row>,
  deadline: number,
): Promise<SystemActivityImportStats> {
  const { history, parts } = await listParts(store.archive);
  const imports = await prisma.eveRefArchiveImport.findMany({
    where: { url: { startsWith: `${history}/` } },
    select: { url: true, etag: true },
  });
  const imported = new Map(imports.map(({ url, etag }) => [url, etag]));
  const pending = parts.filter((part) =>
    part.kind === "archive"
      ? imported.get(part.url) !== part.etag
      : !imported.has(part.url),
  );

  const run = new Import(prisma, store, bulkInsert, deadline);
  let finished = 0;
  for (const part of pending) {
    if (Date.now() > deadline) break;
    // One part at a time: EVE Ref answers bursts with 429s.
    const complete =
      part.kind === "archive"
        ? await run.archive(part) // NOSONAR
        : await run.day(part); // NOSONAR
    if (!complete) break;
    finished++;
  }
  return { ...run.stats, remaining: pending.length - finished };
}
