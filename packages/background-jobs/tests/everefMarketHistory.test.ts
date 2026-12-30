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

import type { MarketHistoryRows } from "../helpers/everefMarketHistory";
import {
  createPlaceholderTypes,
  fetchMarketHistoryFile,
  keepKnownMarketHistory,
  listMarketHistoryFiles,
  loadMarketHistoryParents,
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
  it("lists every year's daily files, oldest first", async () => {
    route = (url) => {
      if (url === `${MARKET_HISTORY_URL}/index.json`) {
        return json({
          directories: [
            { name: "2004", index_url: "https://e.test/2004/index.json" },
            { name: "2003", index_url: "https://e.test/2003/index.json" },
          ],
          files: [{ name: "totals.json", url: "https://e.test/totals.json" }],
        });
      }
      const year = /(\d{4})\/index\.json$/.exec(url)?.[1];
      return year
        ? json({
            files: [
              {
                name: `market-history-${year}-01-02.csv.bz2`,
                url: `https://e.test/${year}/b`,
              },
              {
                name: `market-history-${year}-01-01.csv.bz2`,
                url: `https://e.test/${year}/a`,
              },
              { name: "README.md", url: "https://e.test/readme" },
            ],
          })
        : undefined;
    };
    await expect(listMarketHistoryFiles()).resolves.toEqual([
      { url: "https://e.test/2003/a", date: "2003-01-01" },
      { url: "https://e.test/2003/b", date: "2003-01-02" },
      { url: "https://e.test/2004/a", date: "2004-01-01" },
      { url: "https://e.test/2004/b", date: "2004-01-02" },
    ]);
  });
});

describe("fetchMarketHistoryFile", () => {
  it("downloads and parses a daily file", async () => {
    route = () => new Response(Buffer.from(FILE, "base64"));
    const rows = await fetchMarketHistoryFile({
      url: "https://e.test/a",
      date: "2003-10-01",
    });
    expect(rows.typeIds).toEqual(["34"]);
    expect(rows.volumes).toEqual(["77759379"]);
  });

  it("fails on a file that is not bzip2", async () => {
    route = () => new Response(gzipSync("nope"));
    await expect(
      fetchMarketHistoryFile(
        { url: "https://e.test/a", date: "2003-10-01" },
        { attempts: 1, timeoutMs: 1000 },
      ),
    ).rejects.toThrow();
  });
});

describe("the store", () => {
  const rowsOf = (
    typeIds: string[],
    regionIds: string[],
  ): MarketHistoryRows => {
    const column = (value: string) => typeIds.map(() => value);
    return {
      typeIds,
      regionIds,
      dates: column("2003-10-01"),
      orderCounts: column("1"),
      averages: column("1.00"),
      highests: column("1.00"),
      lowests: column("1.00"),
      volumes: column("5"),
    };
  };

  it("loads every type and region id, the soft-deleted ones included", async () => {
    const types = jest.fn((..._args: unknown[]) =>
      Promise.resolve([{ typeId: 34 }, { typeId: 35 }]),
    );
    const regions = jest.fn((..._args: unknown[]) =>
      Promise.resolve([{ regionId: 10000002 }]),
    );
    const prisma = {
      type: { findMany: types },
      region: { findMany: regions },
    } as unknown as Db;
    await expect(loadMarketHistoryParents(prisma)).resolves.toEqual({
      typeIds: new Set([34, 35]),
      regionIds: new Set([10000002]),
    });
    expect(types).toHaveBeenCalledWith({ select: { typeId: true } });
    expect(regions).toHaveBeenCalledWith({ select: { regionId: true } });
  });

  it("keeps the rows of unknown types, names those types, and skips unknown regions", () => {
    const unknown = {
      typeIds: new Set<number>(),
      regionIds: new Set<number>(),
    };
    const { kept, skipped, missingTypeIds } = keepKnownMarketHistory(
      rowsOf(
        ["34", "1215", "35", "1215", "1216"],
        ["10000002", "10000002", "1", "10000002", "1"],
      ),
      { typeIds: new Set([34, 35]), regionIds: new Set([10000002]) },
      unknown,
    );
    expect(kept).toEqual(
      rowsOf(["34", "1215", "1215"], ["10000002", "10000002", "10000002"]),
    );
    expect(skipped).toBe(2);
    expect(missingTypeIds).toEqual([1215]);
    expect(unknown).toEqual({
      typeIds: new Set([1215]),
      regionIds: new Set([1]),
    });
  });

  it("creates deleted placeholder types in group 0 and adds them to the parents", async () => {
    const createMany = jest.fn((..._args: unknown[]) =>
      Promise.resolve({ count: 2 }),
    );
    const prisma = { type: { createMany } } as unknown as Db;
    const parents = { typeIds: new Set([34]), regionIds: new Set<number>() };

    await expect(
      createPlaceholderTypes(prisma, [1215, 1216], parents),
    ).resolves.toBe(2);
    expect(createMany).toHaveBeenCalledWith({
      data: [1215, 1216].map((typeId) => ({
        typeId,
        groupId: 0,
        name: "",
        description: "",
        published: false,
        isDeleted: true,
      })),
      skipDuplicates: true,
    });
    expect(parents.typeIds).toEqual(new Set([34, 1215, 1216]));
  });

  it("creates no placeholder when every type is known", async () => {
    const createMany = jest.fn();
    const prisma = { type: { createMany } } as unknown as Db;
    await expect(
      createPlaceholderTypes(prisma, [], {
        typeIds: new Set(),
        regionIds: new Set(),
      }),
    ).resolves.toBe(0);
    expect(createMany).not.toHaveBeenCalled();
  });

  it("writes the rows in chunks, leaving stored rows alone", async () => {
    const executeRaw = jest.fn((..._args: unknown[]) => Promise.resolve(7));
    const prisma = { $executeRaw: executeRaw } as unknown as Db;

    const count = 25_001;
    const written = await storeMarketHistoryFile(
      prisma,
      rowsOf(
        Array.from({ length: count }, (_, i) => String(i)),
        Array.from({ length: count }, () => "10000002"),
      ),
    );

    expect(written).toBe(14);
    expect(executeRaw).toHaveBeenCalledTimes(2);
    // Tagged template: [strings, ...values]; the first value is the typeIds.
    expect((executeRaw.mock.calls[0]?.[1] as string[]).length).toBe(25_000);
    expect(executeRaw.mock.calls[1]?.[1]).toEqual(["25000"]);
    expect((executeRaw.mock.calls[0]?.[0] as string[]).join("")).toMatch(
      /ON CONFLICT DO NOTHING$/,
    );
  });
});
