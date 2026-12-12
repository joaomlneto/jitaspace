import { gzipSync } from "node:zlib";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type { Db } from "@jitaspace/db";

import {
  fetchMarketHistoryFile,
  listMarketHistoryFiles,
  loadImportedMarketHistoryFiles,
  MARKET_HISTORY_URL,
  parseMarketHistoryCsv,
  storeMarketHistoryFile,
} from "../helpers/everefMarketHistory";

// "date,region_id,type_id,average,highest,lowest,volume,order_count\n
//  2003-10-01,10000002,34,1.00,1.00,1.00,77759379,671\n", bzip2'd with Python.
const FILE =
  "QlpoOTFBWSZTWahkeLkAACHbgBAQAAd/oAAAruffoCAAdRFNkTI9TJoDJiYgiZqR6jR6TRoAAUdLAElcRhNTJEDK5CIzZxpUwkcXA2i8NBRJCEhfR8h2XxEGqhLqicrTvM9Tc4FkVboRmxNbfGDFCGPxRetICT/F3JFOFCQqGR4uQA==";

type Route = (url: string) => Response | undefined;
let route: Route;
const fetchMock = jest.fn((url: string, _init?: RequestInit) =>
  Promise.resolve(route(url) ?? new Response("not found", { status: 404 })),
);
const json = (body: unknown) => new Response(JSON.stringify(body));

const realFetch = global.fetch;
beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = fetchMock as unknown as typeof fetch;
});
afterEach(() => {
  global.fetch = realFetch;
});

describe("parseMarketHistoryCsv", () => {
  it("finds the columns by name, whatever their order", () => {
    const old = parseMarketHistoryCsv(
      "date,region_id,type_id,average,highest,lowest,volume,order_count\n" +
        "2003-10-01,10000001,18,10.00,11.00,9.00,340,2\n",
    );
    const recent = parseMarketHistoryCsv(
      "average,date,highest,lowest,order_count,volume,http_last_modified,region_id,type_id\n" +
        "10.00,2003-10-01,11.00,9.00,2,340,2026-12-11T11:06:08Z,10000001,18\n",
    );
    expect(old).toEqual({
      typeIds: ["18"],
      regionIds: ["10000001"],
      dates: ["2003-10-01"],
      orderCounts: ["2"],
      averages: ["10.00"],
      highests: ["11.00"],
      lowests: ["9.00"],
      volumes: ["340"],
    });
    expect(recent).toEqual(old);
  });

  it("keeps the last line of a type listed twice, and skips blank lines", () => {
    const rows = parseMarketHistoryCsv(
      "date,region_id,type_id,average,highest,lowest,volume,order_count\r\n" +
        "2003-10-01,10000001,18,10.00,11.00,9.00,340,2\r\n" +
        "\r\n" +
        "2003-10-01,10000001,18,12.00,13.00,9.00,400,3\r\n",
    );
    expect(rows.typeIds).toEqual(["18"]);
    expect(rows.averages).toEqual(["12.00"]);
    expect(rows.orderCounts).toEqual(["3"]);
  });

  it("refuses a file that is not the CSV expected", () => {
    expect(() => parseMarketHistoryCsv("<html>oops</html>")).toThrow(
      /lacks type_id, region_id/,
    );
    expect(() =>
      parseMarketHistoryCsv(
        "date,region_id,type_id,average,highest,lowest,volume,order_count\n" +
          "2003-10-01,10000001,18,10.00\n",
      ),
    ).toThrow(/line 2 is incomplete/);
  });
});

describe("listMarketHistoryFiles", () => {
  it("lists every year's daily files, newest first", async () => {
    route = (url) => {
      if (url === `${MARKET_HISTORY_URL}/index.json`) {
        return json({
          directories: [
            { name: "2003", index_url: "https://e.test/2003/index.json" },
            { name: "2004", index_url: "https://e.test/2004/index.json" },
          ],
          files: [{ name: "totals.json", url: "https://e.test/totals.json" }],
        });
      }
      const year = /(\d{4})\/index\.json$/.exec(url)?.[1];
      return year
        ? json({
            files: [
              {
                name: `market-history-${year}-01-01.csv.bz2`,
                url: `https://e.test/${year}/a`,
                etag: `a${year}`,
              },
              {
                name: `market-history-${year}-01-02.csv.bz2`,
                url: `https://e.test/${year}/b`,
                etag: `b${year}`,
              },
              { name: "README.md", url: "https://e.test/readme" },
            ],
          })
        : undefined;
    };
    await expect(listMarketHistoryFiles()).resolves.toEqual([
      { url: "https://e.test/2004/b", etag: "b2004" },
      { url: "https://e.test/2004/a", etag: "a2004" },
      { url: "https://e.test/2003/b", etag: "b2003" },
      { url: "https://e.test/2003/a", etag: "a2003" },
    ]);
  });

  it("fails on a daily file with no etag", async () => {
    route = (url) =>
      url.endsWith("/market-history/index.json")
        ? json({
            directories: [{ name: "2003", index_url: "https://e.test/y" }],
          })
        : json({
            files: [
              {
                name: "market-history-2003-10-01.csv.bz2",
                url: "https://e.test/a",
              },
            ],
          });
    await expect(listMarketHistoryFiles()).rejects.toThrow(/no etag/);
  });
});

describe("fetchMarketHistoryFile", () => {
  it("downloads and parses a daily file", async () => {
    route = () => new Response(Buffer.from(FILE, "base64"));
    const rows = await fetchMarketHistoryFile({
      url: "https://e.test/a",
      etag: "a",
    });
    expect(rows.typeIds).toEqual(["34"]);
    expect(rows.volumes).toEqual(["77759379"]);
  });

  it("fails on a file that is not bzip2", async () => {
    route = () => new Response(gzipSync("nope"));
    await expect(
      fetchMarketHistoryFile(
        { url: "https://e.test/a", etag: "a" },
        { attempts: 1, timeoutMs: 1000 },
      ),
    ).rejects.toThrow();
  });
});

describe("the store", () => {
  it("loads the etag each file was imported at", async () => {
    const findMany = jest.fn((..._args: unknown[]) =>
      Promise.resolve([{ url: "https://e.test/a", etag: "a" }]),
    );
    const prisma = { eveRefArchiveImport: { findMany } } as unknown as Db;
    const imported = await loadImportedMarketHistoryFiles(prisma);
    expect(imported.get("https://e.test/a")).toBe("a");
    expect(findMany).toHaveBeenCalledWith({
      where: { url: { startsWith: `${MARKET_HISTORY_URL}/` } },
      select: { url: true, etag: true },
    });
  });

  it("writes the rows in chunks and records the file, in one transaction", async () => {
    const executeRaw = jest.fn((..._args: unknown[]) => Promise.resolve(7));
    const upsert = jest.fn((..._args: unknown[]) => Promise.resolve({}));
    const tx = { $executeRaw: executeRaw, eveRefArchiveImport: { upsert } };
    const prisma = {
      $transaction: (fn: (t: typeof tx) => Promise<number>) => fn(tx),
    } as unknown as Db;

    const count = 25_001;
    const column = (value: string) =>
      Array.from({ length: count }, () => value);
    const written = await storeMarketHistoryFile(
      prisma,
      { url: "https://e.test/a", etag: "a" },
      {
        typeIds: Array.from({ length: count }, (_, i) => String(i)),
        regionIds: column("10000002"),
        dates: column("2003-10-01"),
        orderCounts: column("1"),
        averages: column("1.00"),
        highests: column("1.00"),
        lowests: column("1.00"),
        volumes: column("5"),
      },
    );

    expect(written).toBe(14);
    expect(executeRaw).toHaveBeenCalledTimes(2);
    // Tagged template: [strings, ...values]; the first value is the typeIds.
    expect((executeRaw.mock.calls[0]?.[1] as string[]).length).toBe(25_000);
    expect(executeRaw.mock.calls[1]?.[1]).toEqual(["25000"]);
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { url: "https://e.test/a" },
        create: { url: "https://e.test/a", etag: "a" },
      }),
    );
  });
});
