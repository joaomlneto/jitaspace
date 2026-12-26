/**
 * Reads EVE Ref's archive of GET /markets/{region_id}/history
 * (https://data.everef.net/market-history/): one bzip2'd CSV per day since
 * 2003-10-01, in a directory per year. Each row points at its Type and
 * Region. A type the database does not hold gets a placeholder row, so its
 * history is kept; a line naming a region it does not hold is skipped.
 */
import type { Db } from "@jitaspace/db";

import {
  fetchEveRef,
  fetchEveRefIndex,
  PATIENT_EVEREF_REQUESTS,
  readBz2,
} from "./everef.ts";

export const MARKET_HISTORY_URL = "https://data.everef.net/market-history";

/** Rows per INSERT. */
const CHUNK_SIZE = 25_000;

export interface MarketHistoryFile {
  url: string;
  /** The day it covers, e.g. "2003-10-01". */
  date: string;
}

/**
 * A file's rows, one array per column. Values stay as the text EVE Ref wrote,
 * so the database parses the numbers and nothing is rounded on the way.
 */
export interface MarketHistoryRows {
  typeIds: string[];
  regionIds: string[];
  dates: string[];
  orderCounts: string[];
  averages: string[];
  highests: string[];
  lowests: string[];
  volumes: string[];
}

/** The ids a row may point at; see loadMarketHistoryParents. */
export interface MarketHistoryParents {
  /** Grows as placeholders are created. */
  typeIds: Set<number>;
  regionIds: ReadonlySet<number>;
}

/** Every daily file, oldest first. */
export async function listMarketHistoryFiles(
  policy = PATIENT_EVEREF_REQUESTS,
): Promise<MarketHistoryFile[]> {
  const root = await fetchEveRefIndex(
    `${MARKET_HISTORY_URL}/index.json`,
    policy,
  );
  const files: MarketHistoryFile[] = [];
  for (const year of root.directories ?? []) {
    const index = await fetchEveRefIndex(year.index_url, policy); // NOSONAR: one request at a time
    for (const file of index.files ?? []) {
      const date = /^market-history-(\d{4}-\d\d-\d\d)\.csv\.bz2$/.exec(
        file.name,
      )?.[1];
      if (date) files.push({ url: file.url, date });
    }
  }
  return files.sort((a, b) => (a.date < b.date ? -1 : +(a.date > b.date)));
}

const COLUMNS = [
  "type_id",
  "region_id",
  "date",
  "order_count",
  "average",
  "highest",
  "lowest",
  "volume",
] as const;

/**
 * Parses a daily file. The column order changed over the years, so columns
 * are found by name. A type listed twice for a region and day keeps its last
 * line. Throws on a file that is not the CSV expected, so a damaged download
 * fails the run rather than being taken for a quiet day.
 */
export function parseMarketHistoryCsv(csv: string): MarketHistoryRows {
  const lines = csv.split("\n");
  const header = (lines[0] ?? "").trim().split(",");
  const indexes = COLUMNS.map((column) => header.indexOf(column));
  const missing = COLUMNS.filter((_, i) => indexes[i] === -1);
  if (missing.length > 0) {
    throw new Error(`Market history file lacks ${missing.join(", ")}`);
  }

  const byKey = new Map<string, string[]>();
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]?.trim();
    if (!line) continue;
    const fields = line.split(",");
    const row = indexes.map((index) => fields[index] ?? "");
    if (row.includes("")) {
      throw new Error(`Market history line ${i + 1} is incomplete: ${line}`);
    }
    byKey.set(`${row[0]}:${row[1]}:${row[2]}`, row);
  }

  const rows = [...byKey.values()];
  const column = (i: number) => rows.map((row) => row[i] ?? "");
  return {
    typeIds: column(0),
    regionIds: column(1),
    dates: column(2),
    orderCounts: column(3),
    averages: column(4),
    highests: column(5),
    lowests: column(6),
    volumes: column(7),
  };
}

export const fetchMarketHistoryFile = async (
  file: MarketHistoryFile,
  policy = PATIENT_EVEREF_REQUESTS,
) =>
  parseMarketHistoryCsv(
    (await fetchEveRef(file.url, policy, readBz2)).toString("utf8"),
  );

/**
 * Every type and region id a row may point at: the whole of both tables, the
 * ones CCP has removed (soft-deleted) included.
 */
export async function loadMarketHistoryParents(
  prisma: Db,
): Promise<MarketHistoryParents> {
  const [types, regions] = await Promise.all([
    prisma.type.findMany({ select: { typeId: true } }),
    prisma.region.findMany({ select: { regionId: true } }),
  ]);
  return {
    typeIds: new Set(types.map(({ typeId }) => typeId)),
    regionIds: new Set(regions.map(({ regionId }) => regionId)),
  };
}

/** Ids a file named that the database does not hold. */
export interface UnknownMarketHistoryIds {
  typeIds: Set<number>;
  regionIds: Set<number>;
}

/**
 * A file's rows less those whose region the database does not hold. The
 * region ids skipped, and the type ids the database does not hold, are added
 * to `unknown`; `missingTypeIds` are this file's types that need a
 * placeholder before its rows can be stored.
 */
export function keepKnownMarketHistory(
  rows: MarketHistoryRows,
  parents: MarketHistoryParents,
  unknown: UnknownMarketHistoryIds,
) {
  const keep: number[] = [];
  const missingTypeIds = new Set<number>();
  rows.typeIds.forEach((value, i) => {
    const typeId = Number(value);
    const regionId = Number(rows.regionIds[i]);
    if (!parents.regionIds.has(regionId)) {
      unknown.regionIds.add(regionId);
      return;
    }
    if (!parents.typeIds.has(typeId)) {
      unknown.typeIds.add(typeId);
      missingTypeIds.add(typeId);
    }
    keep.push(i);
  });
  const pick = (values: string[]) => keep.map((i) => values[i] ?? "");
  return {
    kept: {
      typeIds: pick(rows.typeIds),
      regionIds: pick(rows.regionIds),
      dates: pick(rows.dates),
      orderCounts: pick(rows.orderCounts),
      averages: pick(rows.averages),
      highests: pick(rows.highests),
      lowests: pick(rows.lowests),
      volumes: pick(rows.volumes),
    },
    skipped: rows.typeIds.length - keep.length,
    missingTypeIds: [...missingTypeIds],
  };
}

/**
 * A placeholder Type for each of `typeIds`, which the history names but the
 * SDE no longer lists: CCP removed them before JitaSpace began ingesting it.
 * Their group, name and description are unknown, so they sit in group 0
 * ("#System") with empty text, unpublished and deleted, until someone finds
 * them. A type the database holds is left alone, and one a later SDE lists
 * again is overwritten by the SDE ingest. Adds the ids to `parents`.
 * Returns how many were created.
 */
export async function createPlaceholderTypes(
  prisma: Db,
  typeIds: number[],
  parents: MarketHistoryParents,
) {
  if (typeIds.length === 0) return 0;
  const { count } = await prisma.type.createMany({
    data: typeIds.map((typeId) => ({
      typeId,
      groupId: 0,
      name: "",
      description: "",
      published: false,
      isDeleted: true,
    })),
    skipDuplicates: true,
  });
  for (const typeId of typeIds) parents.typeIds.add(typeId);
  return count;
}

/**
 * Stores a file's rows. A row already stored is left alone, so storing a file
 * twice, as a retried run does, adds nothing. Returns how many rows were added.
 */
export async function storeMarketHistoryFile(
  prisma: Db,
  rows: MarketHistoryRows,
) {
  let written = 0;
  for (let from = 0; from < rows.typeIds.length; from += CHUNK_SIZE) {
    const chunk = <T>(values: T[]) => values.slice(from, from + CHUNK_SIZE);
    written += await prisma.$executeRaw`
      INSERT INTO "MarketHistory"
        ("typeId", "regionId", "date", "orderCount",
         "average", "highest", "lowest", "volume")
      SELECT * FROM unnest(
        ${chunk(rows.typeIds)}::int[], ${chunk(rows.regionIds)}::int[],
        ${chunk(rows.dates)}::date[], ${chunk(rows.orderCounts)}::int[],
        ${chunk(rows.averages)}::float8[], ${chunk(rows.highests)}::float8[],
        ${chunk(rows.lowests)}::float8[], ${chunk(rows.volumes)}::int8[])
      ON CONFLICT DO NOTHING`; // NOSONAR: in order
  }
  return written;
}
