/**
 * Hourly per-system counts: ESI's GET /universe/system_jumps and
 * /universe/system_kills. Each response counts the hour ending at its
 * Last-Modified and lists only the systems with something to count.
 *
 * ESI is polled for new readings. EVE Ref's archive of the same endpoints
 * (https://data.everef.net/system-jumps/history/ and system-kills): a
 * .tar.xz per past year, then a directory of hourly files per day, supplies
 * the history and whatever a poll missed.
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

/** Snapshots per transaction while reading a yearly tarball. */
const ARCHIVE_FLUSH_EVERY = 50;

/** A day's directory gets no more files this long after the day ended. */
const DAY_SETTLES_AFTER_MS = 2 * HOUR_MS;

/** One reading: the systems it listed and, per column, their counts. */
export interface SystemActivitySnapshot {
  observedAt: Date;
  source: "esi" | "everef";
  systemIds: number[];
  /** One array per count column, each as long as `systemIds`. */
  counts: number[][];
}

/** The transaction client `$transaction` hands its callback. */
export type SystemActivityTx = Parameters<Parameters<Db["$transaction"]>[0]>[0];

/** What sets one of the two endpoints apart. */
export interface SystemActivityStore {
  /** EVE Ref's directory, and the prefix of its file names. */
  archive: string;
  /**
   * A response's systems and counts, or null when it is not a response ESI
   * sends: EVE Ref archived the occasional ESI error or proxy page instead.
   */
  read(
    response: unknown,
  ): Pick<SystemActivitySnapshot, "systemIds" | "counts"> | null;
  /** The stored snapshots observed after `after`, up to `upTo`. */
  snapshots(
    db: Db,
    after: Date,
    upTo: Date,
  ): Promise<Pick<SystemActivitySnapshot, "observedAt" | "source">[]>;
  /** Stores a snapshot and its rows; a snapshot already stored is left alone. */
  insert(tx: SystemActivityTx, snapshot: SystemActivitySnapshot): Promise<void>;
}

/**
 * `SystemActivityStore.read` for an endpoint: validates a response with the
 * endpoint's generated schema, then takes each count column from its entries,
 * in the order `insert` expects.
 */
export const readSystemActivity =
  <Entry extends { system_id: number }>(
    schema: z.ZodType<Entry[]>,
    columns: ((entry: Entry) => number)[],
  ): SystemActivityStore["read"] =>
  (response) => {
    const parsed = schema.safeParse(response);
    if (!parsed.success) return null;
    return {
      systemIds: parsed.data.map((entry) => entry.system_id),
      counts: columns.map((column) => parsed.data.map(column)),
    };
  };

/** A response as a snapshot, or null when it is not one. */
export function parseSystemActivity(
  store: SystemActivityStore,
  response: unknown,
  observedAt: Date,
  source: SystemActivitySnapshot["source"],
): SystemActivitySnapshot | null {
  const read = store.read(response);
  return read && { observedAt, source, ...read };
}

const parseJson = (json: Buffer): unknown => {
  try {
    return JSON.parse(json.toString("utf8"));
  } catch {
    return null;
  }
};

/**
 * The readings held over a stretch of time, to tell which EVE Ref files add
 * nothing. A file is held if it was imported itself, or if we polled the
 * reading it holds: ESI caches these endpoints for an hour, so a response
 * EVE Ref fetched at T is the reading whose Last-Modified falls in the hour
 * up to T.
 */
class HeldReadings {
  private readonly everef = new Set<number>();
  private readonly esi: number[] = [];

  constructor(
    snapshots: Pick<SystemActivitySnapshot, "observedAt" | "source">[],
  ) {
    for (const { observedAt, source } of snapshots) {
      if (source === "esi") this.esi.push(+observedAt);
      else this.everef.add(+observedAt);
    }
  }

  has(fetchedAt: Date) {
    const at = +fetchedAt;
    return (
      this.everef.has(at) ||
      this.esi.some((polled) => polled > at - HOUR_MS && polled <= at)
    );
  }

  add(fetchedAt: Date) {
    this.everef.add(+fetchedAt);
  }
}

const storeSnapshots = (
  prisma: Db,
  store: SystemActivityStore,
  snapshots: SystemActivitySnapshot[],
) =>
  prisma.$transaction(
    async (tx) => {
      for (const snapshot of snapshots) {
        await store.insert(tx, snapshot); // NOSONAR: one transaction, in order
      }
    },
    { timeout: 300_000, maxWait: 60_000 },
  );

/**
 * Stores ESI's current reading, observed at its Last-Modified. False if it
 * was stored already: a second poll in the same cache window.
 */
export async function recordEsiSystemActivity(
  prisma: Db,
  store: SystemActivityStore,
  snapshot: SystemActivitySnapshot,
) {
  const { observedAt } = snapshot;
  const stored = await store.snapshots(
    prisma,
    new Date(+observedAt - 1),
    observedAt,
  );
  if (stored.length > 0) return false;
  await storeSnapshots(prisma, store, [snapshot]);
  return true;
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
async function listParts(store: SystemActivityStore) {
  const history = `https://data.everef.net/${store.archive}/history`;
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
      ...days.sort((a, b) => +b.day - +a.day),
      ...archives.sort((a, b) => b.year - a.year),
    ],
  };
}

export interface SystemActivityImportStats {
  /** Snapshots stored. */
  imported: number;
  /** Files holding an error instead of a response. */
  archivedErrors: number;
  /** Parts not finished when the budget ran out. */
  remaining: number;
}

/** Imports from EVE Ref until `deadline`; see importEveRefSystemActivity. */
class Import {
  readonly stats = { imported: 0, archivedErrors: 0 };

  constructor(
    private readonly prisma: Db,
    private readonly store: SystemActivityStore,
    private readonly deadline: number,
  ) {}

  private get outOfTime() {
    return Date.now() > this.deadline;
  }

  private async heldBetween(from: number, to: number) {
    return new HeldReadings(
      await this.store.snapshots(
        this.prisma,
        new Date(from - HOUR_MS),
        new Date(to),
      ),
    );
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
      const snapshot = parseSystemActivity(
        this.store,
        parseJson(json),
        file.fetchedAt,
        "everef",
      );
      if (snapshot) {
        await storeSnapshots(this.prisma, this.store, [snapshot]); // NOSONAR: in order
        held.add(file.fetchedAt);
        this.stats.imported++;
      } else {
        this.stats.archivedErrors++;
      }
    }

    if (Date.now() >= +part.day + DAY_MS + DAY_SETTLES_AFTER_MS) {
      await this.markImported(part);
    }
    return true;
  }

  /**
   * A yearly tarball; true if it got through all of it. A run that stops
   * part-way keeps what it stored, and the next one skips those snapshots.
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
      let batch: SystemActivitySnapshot[] = [];
      const flush = async () => {
        if (batch.length === 0) return;
        await storeSnapshots(this.prisma, this.store, batch);
        this.stats.imported += batch.length;
        batch = [];
      };

      const read = async (name: string, content: Buffer, fetchedAt: Date) => {
        const json = name.endsWith(".bz2")
          ? await bunzip2(Readable.from([content]))
          : content;
        const snapshot = parseSystemActivity(
          this.store,
          parseJson(json),
          fetchedAt,
          "everef",
        );
        if (!snapshot) {
          this.stats.archivedErrors++;
          return;
        }
        batch.push(snapshot);
        held.add(fetchedAt);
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
 * until `deadline`: on the first runs that is the whole history, afterwards
 * only the readings a poll missed. A reading already held is not fetched
 * again, so once the history is in, a run costs a few index requests.
 */
export async function importEveRefSystemActivity(
  prisma: Db,
  store: SystemActivityStore,
  deadline: number,
): Promise<SystemActivityImportStats> {
  const { history, parts } = await listParts(store);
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

  const run = new Import(prisma, store, deadline);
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
