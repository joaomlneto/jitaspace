/**
 * Reads one of EVE Ref's archives of an ESI endpoint in the order it was
 * recorded. They share a layout under
 * https://data.everef.net/<archive>/history/: a .tar.xz per past year, then a
 * directory per day holding one bzip2'd JSON file per reading.
 */
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";

import {
  eachTarXzFile,
  EVEREF_ARCHIVE_REQUESTS,
  fetchEveRef,
  fetchEveRefIndex,
  parseJsonOrNull,
  PATIENT_EVEREF_REQUESTS,
  readBz2,
  snapshotTimeFromName,
} from "./everef.ts";

const DAY_MS = 86_400_000;

export interface EveRefSnapshot {
  /** When EVE Ref fetched the response. */
  fetchedAt: Date;
  /**
   * The response; null when the file holds something other than JSON. A
   * reading in a day directory is only downloaded when this is called. Call
   * it before asking for the next reading: a year's spool is deleted once the
   * iteration moves past it.
   */
  read(): Promise<unknown>;
}

/**
 * Spools a yearly tarball's readings after `after` into `dir` and returns
 * them oldest first. Its entries are in no particular order, so all are read
 * before the first is returned; a year of a large endpoint is more than fits
 * in memory, hence the files. Identical responses are kept once: most
 * endpoints change far less often than they are read.
 */
async function spoolYear(url: string, after: Date | null, dir: string) {
  const spooled = new Set<string>();
  const readings: { fetchedAt: Date; file: string }[] = [];
  await fetchEveRef(url, EVEREF_ARCHIVE_REQUESTS, (response) => {
    spooled.clear();
    readings.length = 0;
    return eachTarXzFile(response, (name) => {
      const fetchedAt = snapshotTimeFromName(name);
      if (fetchedAt === null || (after !== null && fetchedAt <= after)) {
        return null;
      }
      return async (content) => {
        const file = join(
          dir,
          createHash("sha256").update(content).digest("hex"),
        );
        if (!spooled.has(file)) {
          spooled.add(file);
          await writeFile(file, gzipSync(content, { level: 1 }));
        }
        readings.push({ fetchedAt, file });
      };
    });
  });
  return readings.sort((a, b) => +a.fetchedAt - +b.fetchedAt);
}

/**
 * Every reading EVE Ref archived after `after`, oldest first. Stop iterating
 * to stop fetching: nothing is requested ahead of the reading being consumed,
 * apart from the yearly tarball it is in.
 */
export async function* eachEveRefSnapshot(
  archive: string,
  after: Date | null,
): AsyncGenerator<EveRefSnapshot> {
  const root = await fetchEveRefIndex(
    `https://data.everef.net/${archive}/history/index.json`,
    PATIENT_EVEREF_REQUESTS,
  );
  const afterYear = after?.getUTCFullYear() ?? 0;

  const years = (root.files ?? [])
    .flatMap((file) => {
      const year = Number(/-(\d{4})\.tar\.xz$/.exec(file.name)?.[1]);
      return Number.isInteger(year) && year >= afterYear
        ? [{ year, url: file.url }]
        : [];
    })
    .sort((a, b) => a.year - b.year);
  for (const { url } of years) {
    const dir = await mkdtemp(join(tmpdir(), "everef-")); // NOSONAR: one year at a time
    try {
      const readings = await spoolYear(url, after, dir); // NOSONAR: one request at a time
      for (const { fetchedAt, file } of readings) {
        yield {
          fetchedAt,
          read: async () => parseJsonOrNull(gunzipSync(await readFile(file))),
        };
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  const yearDirs = (root.directories ?? [])
    .filter((dir) => Number(dir.name) >= afterYear)
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const yearDir of yearDirs) {
    const index = await fetchEveRefIndex(
      yearDir.index_url,
      PATIENT_EVEREF_REQUESTS,
    ); // NOSONAR: one request at a time
    const days = (index.directories ?? [])
      .flatMap((dir) => {
        const day = new Date(`${dir.name}T00:00:00Z`);
        // A day may still hold readings after `after` if it is that same day.
        return Number.isNaN(+day) || (after !== null && +day + DAY_MS <= +after)
          ? []
          : [{ day, url: dir.index_url }];
      })
      .sort((a, b) => +a.day - +b.day);
    for (const day of days) {
      const dayIndex = await fetchEveRefIndex(day.url, PATIENT_EVEREF_REQUESTS); // NOSONAR: one request at a time
      const files = (dayIndex.files ?? [])
        .flatMap((file) => {
          const fetchedAt = snapshotTimeFromName(file.name);
          return fetchedAt !== null &&
            file.name.endsWith(".json.bz2") &&
            (after === null || fetchedAt > after)
            ? [{ fetchedAt, url: file.url }]
            : [];
        })
        .sort((a, b) => +a.fetchedAt - +b.fetchedAt);
      for (const file of files) {
        yield {
          fetchedAt: file.fetchedAt,
          read: async () =>
            parseJsonOrNull(
              await fetchEveRef(file.url, PATIENT_EVEREF_REQUESTS, readBz2),
            ),
        };
      }
    }
  }
}
