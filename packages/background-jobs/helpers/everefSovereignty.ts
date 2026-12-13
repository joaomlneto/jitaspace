/**
 * Reads EVE Ref's archive of GET /sovereignty/map
 * (https://data.everef.net/sovereignty-map/history/): yearly tarballs for
 * 2017-11 to 2022-12, then one bzip2'd JSON file per hour in a directory per
 * day. Requests go one at a time: EVE Ref answers bursts with 429s.
 */
import tar from "tar-stream";
import bz2 from "unbzip2-stream";

import type {
  SovereigntyMapEntry,
  SovereigntyObservation,
} from "./sovereigntyHistory.ts";
import {
  EVEREF_ARCHIVE_REQUESTS,
  fetchEveRef,
  fetchEveRefIndex,
  PATIENT_EVEREF_REQUESTS,
  readBz2,
  snapshotTimeFromName,
  toNodeStream,
} from "./everef.ts";
import {
  isKSpaceSolarSystemId,
  observationFromMap,
} from "./sovereigntyHistory.ts";

export {
  PATIENT_EVEREF_REQUESTS,
  QUICK_EVEREF_REQUESTS,
  snapshotTimeFromName,
} from "./everef.ts";
export type { EveRefRequestPolicy } from "./everef.ts";

const HISTORY_URL = "https://data.everef.net/sovereignty-map/history";

export interface EveRefYearArchive {
  kind: "archive";
  year: number;
  url: string;
}

export interface EveRefDay {
  kind: "day";
  /** UTC midnight. */
  day: Date;
  indexUrl: string;
}

/**
 * The archive's parts, oldest first, skipping any wholly at or before
 * `after`. Lists day directories but not their files, so a short gap costs a
 * couple of requests.
 */
export async function listEveRefSovereigntyArchive(
  after: Date | null,
  policy = PATIENT_EVEREF_REQUESTS,
): Promise<(EveRefYearArchive | EveRefDay)[]> {
  const root = await fetchEveRefIndex(`${HISTORY_URL}/index.json`, policy);
  const afterYear = after?.getUTCFullYear() ?? 0;

  const archives: EveRefYearArchive[] = (root.files ?? [])
    .flatMap((file) => {
      const year = Number(
        /sovereignty-map-(\d{4})\.tar\.bz2$/.exec(file.name)?.[1],
      );
      return Number.isInteger(year)
        ? [{ kind: "archive" as const, year, url: file.url }]
        : [];
    })
    .filter((archive) => archive.year >= afterYear)
    .sort((a, b) => a.year - b.year);

  const days: EveRefDay[] = [];
  const years = (root.directories ?? [])
    .filter((dir) => Number(dir.name) >= afterYear)
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const year of years) {
    const index = await fetchEveRefIndex(year.index_url, policy); // NOSONAR: one request at a time
    for (const dir of index.directories ?? []) {
      const day = new Date(`${dir.name}T00:00:00Z`);
      if (Number.isNaN(+day)) continue;
      // A day may still hold snapshots after `after` if it is that same day.
      if (after !== null && +day + 86_400_000 <= +after) continue;
      days.push({ kind: "day", day, indexUrl: dir.index_url });
    }
  }
  days.sort((a, b) => +a.day - +b.day);
  return [...archives, ...days];
}

/** The hourly files of one day directory, oldest first. */
export async function listEveRefDay(
  day: EveRefDay,
  policy = PATIENT_EVEREF_REQUESTS,
) {
  const index = await fetchEveRefIndex(day.indexUrl, policy);
  return (index.files ?? [])
    .flatMap((file) => {
      const observedAt = snapshotTimeFromName(file.name);
      return observedAt && file.name.endsWith(".json.bz2")
        ? [{ observedAt, url: file.url }]
        : [];
    })
    .sort((a, b) => +a.observedAt - +b.observedAt);
}

/**
 * A /sovereignty/map response as EVE Ref archived it, or null when it archived
 * an error instead: ESI's (`{"error":"Timeout contacting tranquility"}`) or a
 * proxy's HTML page, both found in the 2018 archive.
 */
const parseMapResponse = (json: Buffer): SovereigntyMapEntry[] | null => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json.toString("utf8"));
  } catch {
    return null;
  }
  return Array.isArray(parsed) ? (parsed as SovereigntyMapEntry[]) : null;
};

/** One hourly file, as an observation; null if it holds an ESI error. */
export async function fetchEveRefSnapshot(
  file: { observedAt: Date; url: string },
  policy = PATIENT_EVEREF_REQUESTS,
): Promise<SovereigntyObservation | null> {
  const json = await fetchEveRef(file.url, policy, readBz2);
  const entries = parseMapResponse(json);
  return entries && observationFromMap(entries, file.observedAt, "everef");
}

/** Reads a yearly tarball into compact snapshots; see readEveRefYearArchive. */
async function collectArchive(response: Response, after: Date | null) {
  const holders: SovereigntyMapEntry[] = [];
  const holderIds = new Map<string, number>();
  const systemIds: number[] = [];
  const systemIndex = new Map<number, number>();
  const snapshots: { observedAt: Date; holderBySystem: Uint16Array }[] = [];
  const NOT_LISTED = 0xffff;
  let errors = 0;

  const keep = (entries: SovereigntyMapEntry[], observedAt: Date) => {
    const kSpace = entries.filter((entry) =>
      isKSpaceSolarSystemId(entry.system_id),
    );
    for (const entry of kSpace) {
      if (!systemIndex.has(entry.system_id)) {
        systemIndex.set(entry.system_id, systemIds.length);
        systemIds.push(entry.system_id);
      }
    }
    const holderBySystem = new Uint16Array(systemIds.length).fill(NOT_LISTED);
    for (const entry of kSpace) {
      const key = `${entry.alliance_id}:${entry.corporation_id}:${entry.faction_id}`;
      let id = holderIds.get(key);
      if (id === undefined) {
        id = holders.length;
        if (id >= NOT_LISTED) throw new Error("Too many distinct holders");
        holderIds.set(key, id);
        holders.push({ ...entry, system_id: 0 });
      }
      const index = systemIndex.get(entry.system_id);
      if (index !== undefined) holderBySystem[index] = id;
    }
    snapshots.push({ observedAt, holderBySystem });
  };

  const source = toNodeStream(response);
  const decompress = bz2();
  const extract = tar.extract();
  await new Promise<void>((resolve, reject) => {
    source.on("error", reject);
    decompress.on("error", reject);
    extract.on("error", reject);
    extract.on("entry", (header, stream, next) => {
      const observedAt = snapshotTimeFromName(header.name);
      if (
        header.type !== "file" ||
        observedAt === null ||
        (after !== null && +observedAt <= +after)
      ) {
        stream.on("end", () => next());
        stream.resume();
        return;
      }
      const chunks: Buffer[] = [];
      stream.on("data", (chunk: Buffer) => chunks.push(chunk));
      stream.on("error", reject);
      stream.on("end", () => {
        const entries = parseMapResponse(Buffer.concat(chunks));
        if (entries) keep(entries, observedAt);
        else errors++;
        next();
      });
    });
    extract.on("finish", resolve);
    source.pipe(decompress).pipe(extract);
  });

  return { holders, systemIds, snapshots, errors };
}

/**
 * A yearly tarball's snapshots after `after`, oldest first. Its entries are in
 * no particular order, so all of them are read before the first is returned;
 * each is kept compact (a small integer per system, indexing the distinct
 * holders) and only expanded as it is iterated, since the 2018 archive alone
 * holds ~7,900 snapshots of ~5,400 systems.
 */
export async function readEveRefYearArchive(
  archive: EveRefYearArchive,
  after: Date | null,
): Promise<{
  count: number;
  /** Entries holding an error rather than a map. */
  errors: number;
  observations: Iterable<SovereigntyObservation>;
}> {
  const { holders, systemIds, snapshots, errors } = await fetchEveRef(
    archive.url,
    EVEREF_ARCHIVE_REQUESTS,
    (response) => collectArchive(response, after),
  );
  snapshots.sort((a, b) => +a.observedAt - +b.observedAt);
  function* expand() {
    for (const { observedAt, holderBySystem } of snapshots) {
      const entries: SovereigntyMapEntry[] = [];
      holderBySystem.forEach((id, index) => {
        const holder = holders[id];
        const systemId = systemIds[index];
        if (holder && systemId !== undefined) {
          entries.push({ ...holder, system_id: systemId });
        }
      });
      yield observationFromMap(entries, observedAt, "everef");
    }
  }
  return { count: snapshots.length, errors, observations: expand() };
}
