/**
 * Reads one of EVE Ref's archives of an ESI endpoint in the order it was
 * recorded. They share a layout under
 * https://data.everef.net/<archive>/history/: a .tar.xz per past year, then a
 * directory per day holding one bzip2'd JSON file per reading.
 */
import { createHash } from "node:crypto";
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
   * reading in a day directory is only downloaded when this is called.
   */
  read(): Promise<unknown>;
}

/**
 * A yearly tarball's readings after `after`, oldest first. Its entries are in
 * no particular order, so all are read before the first is returned. Each is
 * held gzipped, and identical responses are held once: most endpoints change
 * far less often than they are read.
 */
async function readYear(url: string, after: Date | null) {
  const contents = new Map<string, Buffer>();
  const readings: { fetchedAt: Date; hash: string }[] = [];
  await fetchEveRef(url, EVEREF_ARCHIVE_REQUESTS, (response) => {
    contents.clear();
    readings.length = 0;
    return eachTarXzFile(response, (name) => {
      const fetchedAt = snapshotTimeFromName(name);
      if (fetchedAt === null || (after !== null && fetchedAt <= after)) {
        return null;
      }
      return (content) => {
        const hash = createHash("sha1").update(content).digest("base64");
        if (!contents.has(hash)) contents.set(hash, gzipSync(content));
        readings.push({ fetchedAt, hash });
        return Promise.resolve();
      };
    });
  });
  readings.sort((a, b) => +a.fetchedAt - +b.fetchedAt);
  return { contents, readings };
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
    const { contents, readings } = await readYear(url, after); // NOSONAR: one request at a time
    for (const { fetchedAt, hash } of readings) {
      const content = contents.get(hash);
      yield {
        fetchedAt,
        read: () =>
          Promise.resolve(
            content ? parseJsonOrNull(gunzipSync(content)) : null,
          ),
      };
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
