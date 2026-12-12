/**
 * Reads EVE Ref's archive of GET /markets/{region_id}/history
 * (https://data.everef.net/market-history/): one bzip2'd CSV per day since
 * 2003-10-01, in a directory per year. EVE Ref keeps rewriting the files of
 * the last year or so as ESI reports more of those days.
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
  etag: string;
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

/** Every daily file, newest first. */
export async function listMarketHistoryFiles(
  policy = PATIENT_EVEREF_REQUESTS,
): Promise<MarketHistoryFile[]> {
  const root = await fetchEveRefIndex(
    `${MARKET_HISTORY_URL}/index.json`,
    policy,
  );
  const files: (MarketHistoryFile & { name: string })[] = [];
  for (const year of root.directories ?? []) {
    const index = await fetchEveRefIndex(year.index_url, policy); // NOSONAR: one request at a time
    for (const file of index.files ?? []) {
      if (!/^market-history-\d{4}-\d\d-\d\d\.csv\.bz2$/.test(file.name)) {
        continue;
      }
      if (!file.etag) throw new Error(`EVE Ref lists ${file.url} with no etag`);
      files.push({ name: file.name, url: file.url, etag: file.etag });
    }
  }
  return files
    .sort((a, b) => b.name.localeCompare(a.name))
    .map(({ url, etag }) => ({ url, etag }));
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
 * is never recorded as imported.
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

/** The etag each file had when it was last imported, by URL. */
export async function loadImportedMarketHistoryFiles(prisma: Db) {
  const imports = await prisma.eveRefArchiveImport.findMany({
    where: { url: { startsWith: `${MARKET_HISTORY_URL}/` } },
    select: { url: true, etag: true },
  });
  return new Map(imports.map(({ url, etag }) => [url, etag]));
}

/**
 * Stores a file's rows and records the file as imported, in one transaction.
 * A day already stored is only rewritten where its figures differ. Returns
 * how many rows were added or changed.
 */
export async function storeMarketHistoryFile(
  prisma: Db,
  file: MarketHistoryFile,
  rows: MarketHistoryRows,
) {
  return prisma.$transaction(
    async (tx) => {
      let written = 0;
      for (let from = 0; from < rows.typeIds.length; from += CHUNK_SIZE) {
        const chunk = <T>(values: T[]) => values.slice(from, from + CHUNK_SIZE);
        written += await tx.$executeRaw`
          INSERT INTO "MarketHistory" AS stored
            ("typeId", "regionId", "date", "orderCount",
             "average", "highest", "lowest", "volume")
          SELECT * FROM unnest(
            ${chunk(rows.typeIds)}::int[], ${chunk(rows.regionIds)}::int[],
            ${chunk(rows.dates)}::date[], ${chunk(rows.orderCounts)}::int[],
            ${chunk(rows.averages)}::float8[], ${chunk(rows.highests)}::float8[],
            ${chunk(rows.lowests)}::float8[], ${chunk(rows.volumes)}::int8[])
          ON CONFLICT ("typeId", "regionId", "date") DO UPDATE SET
            "orderCount" = EXCLUDED."orderCount",
            "average" = EXCLUDED."average",
            "highest" = EXCLUDED."highest",
            "lowest" = EXCLUDED."lowest",
            "volume" = EXCLUDED."volume"
          WHERE (stored."orderCount", stored."average", stored."highest",
                 stored."lowest", stored."volume")
            IS DISTINCT FROM
                (EXCLUDED."orderCount", EXCLUDED."average", EXCLUDED."highest",
                 EXCLUDED."lowest", EXCLUDED."volume")`; // NOSONAR: in order, one transaction
      }
      await tx.eveRefArchiveImport.upsert({
        where: { url: file.url },
        create: { url: file.url, etag: file.etag },
        update: { etag: file.etag, importedAt: new Date() },
      });
      return written;
    },
    { timeout: 300_000, maxWait: 60_000 },
  );
}
