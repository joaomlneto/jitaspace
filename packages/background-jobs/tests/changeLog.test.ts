import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type { Db } from "@jitaspace/db";
import {
  getMarketsPricesQueryResponseSchema,
  getSovereigntyCampaignsQueryResponseSchema,
} from "@jitaspace/esi-client";

import type { JobLogger } from "../core";
import type * as ChangeLog from "../helpers/changeLog";
import type { ChangeLogStore } from "../helpers/changeLog";
import type { EveRefSnapshot } from "../helpers/everefSnapshots";

// @swc/jest doesn't hoist jest.mock, so the state the factory closes over is
// declared first and the module under test is imported lazily in beforeAll.
let archive: { at: string; json: unknown }[];
let archiveError: Error | null;
const archiveAfter: (Date | null)[] = [];
const downloaded: string[] = [];
jest.mock("../helpers/everefSnapshots.ts", () => ({
  // eslint-disable-next-line @typescript-eslint/require-await
  async *eachEveRefSnapshot(
    _archive: string,
    after: Date | null,
  ): AsyncGenerator<EveRefSnapshot> {
    archiveAfter.push(after);
    if (archiveError) throw archiveError;
    for (const { at, json } of archive) {
      const fetchedAt = new Date(at);
      if (after !== null && fetchedAt <= after) continue;
      yield {
        fetchedAt,
        read: () => {
          downloaded.push(at);
          return Promise.resolve(json);
        },
      };
    }
  },
}));

let changeLog: typeof ChangeLog;
let store: ChangeLogStore;
beforeAll(async () => {
  changeLog = await import("../helpers/changeLog");
  store = changeLog.defineChangeLog({
    endpoint: "/markets/prices",
    archive: "markets-prices",
    table: "MarketPrice",
    schema: getMarketsPricesQueryResponseSchema,
    columns: { typeId: "int", adjustedPrice: "float8", averagePrice: "float8" },
    keys: ["typeId"],
    rows: (prices) =>
      prices.map((p) => ({
        typeId: p.type_id,
        adjustedPrice: p.adjusted_price,
        averagePrice: p.average_price,
      })),
  });
});

const price = (
  type_id: number,
  adjusted_price: number,
  average_price?: number,
) => ({
  type_id,
  adjusted_price,
  average_price,
});

describe("defineChangeLog", () => {
  it("splits the columns into keys and values, in the order given", () => {
    expect(store.keys).toEqual([{ name: "typeId", type: "int" }]);
    expect(store.values).toEqual([
      { name: "adjustedPrice", type: "float8" },
      { name: "averagePrice", type: "float8" },
    ]);
  });
});

describe("parseChangeLogEntries", () => {
  it("keys each row's values by its key", () => {
    expect(
      changeLog.parseChangeLogEntries(store, [price(34, 4.5, 4), price(35, 9)]),
    ).toEqual(
      new Map([
        ["[34]", "[4.5,4]"],
        ["[35]", "[9,null]"],
      ]),
    );
  });

  it("writes timestamps as the database returns them", () => {
    const campaigns = changeLog.defineChangeLog({
      endpoint: "/sovereignty/campaigns",
      archive: "sovereignty-campaigns",
      table: "SovereigntyCampaign",
      schema: getSovereigntyCampaignsQueryResponseSchema,
      columns: { campaignId: "int", startTime: "timestamp", open: "bool" },
      keys: ["campaignId"],
      rows: (list) =>
        list.map((c) => ({
          campaignId: c.campaign_id,
          startTime: c.start_time,
          open: c.event_type === "station_freeport",
        })),
    });
    expect(
      changeLog.parseChangeLogEntries(campaigns, [
        {
          campaign_id: 32833,
          constellation_id: 20000125,
          event_type: "ihub_defense",
          solar_system_id: 30000856,
          start_time: "2026-12-12T17:07:20Z",
          structure_id: 1018253388776,
        },
      ]),
    ).toEqual(new Map([["[32833]", '["2026-12-12T17:07:20.000Z",false]']]));
  });

  it("refuses anything the endpoint's schema refuses", () => {
    const bad: unknown[] = [
      { error: "Timeout contacting tranquility" },
      [null],
      [{ adjusted_price: 1 }],
      [{ type_id: "34" }],
      [{ type_id: 34.5 }],
      [{ type_id: 34, adjusted_price: "1" }],
    ];
    for (const response of bad) {
      expect(changeLog.parseChangeLogEntries(store, response)).toBeNull();
    }
  });

  it("refuses a row without its key", () => {
    const loose = { ...store, rows: () => [{ typeId: undefined }] };
    expect(changeLog.parseChangeLogEntries(loose, [])).toBeNull();
  });
});

describe("diffChangeLog", () => {
  it("closes what changed or went, and opens what changed or came", () => {
    const state = new Map([
      ["[1]", "[10]"],
      ["[2]", "[20]"],
      ["[3]", "[30]"],
    ]);
    const next = new Map([
      ["[1]", "[10]"],
      ["[2]", "[21]"],
      ["[4]", "[40]"],
    ]);
    expect(changeLog.diffChangeLog(state, next)).toEqual({
      closed: [[2], [3]],
      opened: [
        [2, 21],
        [4, 40],
      ],
    });
  });
});

describe("changeLogDb", () => {
  it("loads the current list in the parsed form", async () => {
    const queryRaw = jest.fn((..._args: unknown[]) =>
      Promise.resolve([
        { typeId: 34, adjustedPrice: 4.5, averagePrice: null },
        {
          typeId: 35n,
          adjustedPrice: new Date("2026-01-01T00:00:00Z"),
          averagePrice: 1,
        },
      ]),
    );
    const state = await changeLog.changeLogDb.loadState(
      { $queryRaw: queryRaw } as unknown as Db,
      store,
    );
    expect(state).toEqual(
      new Map([
        ["[34]", "[4.5,null]"],
        ["[35]", '["2026-01-01T00:00:00.000Z",1]'],
      ]),
    );
    const sql = queryRaw.mock.calls[0]?.[0] as { text: string };
    expect(sql.text.replace(/\s+/g, " ")).toContain(
      'SELECT "typeId","adjustedPrice","averagePrice" FROM "MarketPrice" WHERE "validUntil" IS NULL',
    );
  });

  it("asks for the endpoint's latest reading", async () => {
    const findFirst = jest.fn((..._args: unknown[]) => Promise.resolve(null));
    await changeLog.changeLogDb.latestReading(
      { esiSnapshot: { findFirst } } as unknown as Db,
      store,
    );
    expect(findFirst).toHaveBeenCalledWith({
      where: { endpoint: "/markets/prices" },
      orderBy: { observedAt: "desc" },
      select: { observedAt: true, source: true },
    });
  });

  it("closes rows, opens rows and records the reading in one transaction", async () => {
    const executeRaw = jest.fn((..._args: unknown[]) => Promise.resolve(1));
    const createMany = jest.fn((..._args: unknown[]) => Promise.resolve({}));
    const tx = { $executeRaw: executeRaw, esiSnapshot: { createMany } };
    const prisma = {
      $transaction: (fn: (t: typeof tx) => Promise<void>) => fn(tx),
    } as unknown as Db;
    const observedAt = new Date("2026-12-12T11:50:44Z");
    const timed: ChangeLogStore = {
      ...store,
      values: [{ name: "startsAt", type: "timestamp" }],
    };

    await changeLog.changeLogDb.apply(
      prisma,
      timed,
      { observedAt, source: "esi", entryCount: 2 },
      { closed: [[34], [36]], opened: [[34, "2026-12-12T17:07:20.000Z"]] },
    );

    const [update, insert] = executeRaw.mock.calls.map(
      ([sql]) => sql as { text: string; values: unknown[] },
    );
    expect(update?.text.replace(/\s+/g, " ")).toContain(
      `UPDATE "MarketPrice" AS t SET "validUntil" = $1::timestamptz AT TIME ZONE 'UTC' FROM unnest($2::int[]) AS u(c0) WHERE t."validUntil" IS NULL AND t."typeId" = u.c0`,
    );
    expect(update?.values).toEqual([observedAt, [34, 36]]);
    expect(insert?.text.replace(/\s+/g, " ")).toContain(
      `INSERT INTO "MarketPrice" ("typeId","startsAt", "validFrom") SELECT u.c0,u.c1 AT TIME ZONE 'UTC', $1::timestamptz AT TIME ZONE 'UTC' FROM unnest($2::int[],$3::timestamptz[]) AS u(c0,c1)`,
    );
    expect(insert?.values).toEqual([
      observedAt,
      [34],
      ["2026-12-12T17:07:20.000Z"],
    ]);
    expect(createMany).toHaveBeenCalledWith({
      data: [
        {
          endpoint: "/markets/prices",
          observedAt,
          source: "esi",
          entryCount: 2,
        },
      ],
      skipDuplicates: true,
    });

    executeRaw.mockClear();
    await changeLog.changeLogDb.apply(
      prisma,
      store,
      { observedAt, source: "everef", entryCount: 2 },
      { closed: [], opened: [] },
    );
    expect(executeRaw).not.toHaveBeenCalled();
    expect(createMany).toHaveBeenCalledTimes(2);
  });
});

describe("trackChangeLog", () => {
  // The database, in memory: what loadState and latestReading return, and
  // every reading applied.
  let state: Map<string, string>;
  let latest: { observedAt: Date; source: "esi" | "everef" } | null;
  let applied: { at: string; source: string; opened: number; closed: number }[];
  const logger = { info: jest.fn(), warn: jest.fn() } as unknown as JobLogger;
  const prisma = {} as Db;
  let esi: { data: unknown; headers: Record<string, unknown> };
  const pollEsi = jest.fn(() => Promise.resolve(esi));
  const NOW = +new Date("2026-12-12T12:10:00Z");

  const run = () => changeLog.trackChangeLog(prisma, store, pollEsi, logger);

  beforeEach(() => {
    jest.clearAllMocks();
    state = new Map();
    latest = null;
    applied = [];
    archive = [];
    archiveError = null;
    archiveAfter.length = 0;
    downloaded.length = 0;
    esi = {
      data: [price(34, 5), price(35, 9)],
      headers: { "last-modified": "Sat, 12 Dec 2026 11:50:44 GMT" },
    };
    jest.spyOn(Date, "now").mockReturnValue(NOW);
    jest
      .spyOn(changeLog.changeLogDb, "loadState")
      .mockImplementation(() => Promise.resolve(new Map(state)));
    jest
      .spyOn(changeLog.changeLogDb, "latestReading")
      .mockImplementation(() => Promise.resolve(latest));
    jest
      .spyOn(changeLog.changeLogDb, "apply")
      .mockImplementation((_prisma, _store, reading, changes) => {
        applied.push({
          at: reading.observedAt.toISOString(),
          source: reading.source,
          opened: changes.opened.length,
          closed: changes.closed.length,
        });
        return Promise.resolve();
      });
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("replays EVE Ref from the start, then adds ESI's reading", async () => {
    archive = [
      { at: "2026-12-12T08:27:05Z", json: [price(34, 4), price(35, 9)] },
      { at: "2026-12-12T09:27:05Z", json: [price(34, 4), price(35, 9)] },
      { at: "2026-12-12T10:27:05Z", json: { error: "Timeout" } },
    ];
    await expect(run()).resolves.toEqual({
      stats: {
        readings: 3,
        changes: 3,
        skipped: 1,
        caughtUp: true,
        esi: { observedAt: "2026-12-12T11:50:44.000Z", recorded: true },
        latest: "2026-12-12T11:50:44.000Z",
      },
    });
    expect(archiveAfter).toEqual([null]);
    expect(applied).toEqual([
      {
        at: "2026-12-12T08:27:05.000Z",
        source: "everef",
        opened: 2,
        closed: 0,
      },
      {
        at: "2026-12-12T09:27:05.000Z",
        source: "everef",
        opened: 0,
        closed: 0,
      },
      { at: "2026-12-12T11:50:44.000Z", source: "esi", opened: 1, closed: 1 },
    ]);
  });

  it("resumes after the last reading, skipping the files our own poll covered", async () => {
    state = new Map([
      ["[34]", "[5,null]"],
      ["[35]", "[9,null]"],
    ]);
    latest = { observedAt: new Date("2026-12-12T10:50:44Z"), source: "esi" };
    archive = [
      { at: "2026-12-12T10:27:05Z", json: [] },
      // Fetched within an hour of our 10:50:44 reading: the same response.
      { at: "2026-12-12T11:27:05Z", json: [price(34, 1)] },
    ];
    await expect(run()).resolves.toMatchObject({
      stats: { readings: 1, changes: 0, skipped: 0, caughtUp: true },
    });
    expect(archiveAfter).toEqual([latest.observedAt]);
    expect(downloaded).toEqual([]);
    expect(applied).toEqual([
      { at: "2026-12-12T11:50:44.000Z", source: "esi", opened: 0, closed: 0 },
    ]);
  });

  it("takes an EVE Ref file our polls missed", async () => {
    latest = { observedAt: new Date("2026-12-12T08:50:44Z"), source: "esi" };
    archive = [{ at: "2026-12-12T10:27:05Z", json: [price(34, 5)] }];
    await run();
    expect(applied.map((reading) => reading.source)).toEqual(["everef", "esi"]);
  });

  it("does not record ESI's reading twice in one cache window", async () => {
    latest = { observedAt: new Date("2026-12-12T11:50:44Z"), source: "esi" };
    await expect(run()).resolves.toMatchObject({
      stats: {
        readings: 0,
        esi: { observedAt: "2026-12-12T11:50:44.000Z", recorded: false },
      },
    });
    expect(applied).toEqual([]);
  });

  it("leaves ESI alone until the replay has caught up", async () => {
    archive = [
      { at: "2025-01-01T00:27:05Z", json: [price(34, 4)] },
      { at: "2025-01-01T01:27:05Z", json: [price(34, 4)] },
    ];
    // The budget runs out after the first reading.
    let calls = 0;
    jest
      .spyOn(Date, "now")
      .mockImplementation(() => NOW + (calls++ < 2 ? 0 : 31 * 60_000));
    await expect(run()).resolves.toMatchObject({
      stats: {
        readings: 1,
        caughtUp: false,
        esi: null,
        latest: "2025-01-01T00:27:05.000Z",
      },
    });
    expect(pollEsi).not.toHaveBeenCalled();
  });

  it("skips a reading cut short rather than ending half the list", async () => {
    state = new Map(
      Array.from({ length: 20 }, (_, i) => [`[${i}]`, "[1,null]"]),
    );
    archive = [
      {
        at: "2026-12-12T08:27:05Z",
        json: Array.from({ length: 9 }, (_, i) => price(i, 1)),
      },
    ];
    esi.data = Array.from({ length: 10 }, (_, i) => price(i, 1));
    await expect(run()).resolves.toMatchObject({
      stats: { readings: 1, skipped: 1 },
    });
    expect(applied).toEqual([
      { at: "2026-12-12T11:50:44.000Z", source: "esi", opened: 0, closed: 10 },
    ]);
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it("fails when ESI's own response is not usable", async () => {
    esi.data = { error: "Timeout contacting tranquility" };
    await expect(run()).rejects.toThrow(/no usable \/markets\/prices/);
  });

  it("takes ESI's reading despite an EVE Ref failure, once the history is in", async () => {
    archiveError = new Error("EVE Ref is down");
    latest = { observedAt: new Date("2026-12-12T08:50:44Z"), source: "esi" };
    await expect(run()).resolves.toMatchObject({
      stats: { readings: 1, caughtUp: true },
    });
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("markets-prices"),
      { error: "EVE Ref is down" },
    );
  });

  it("fails on an EVE Ref failure while the history is still being replayed", async () => {
    archiveError = new Error("EVE Ref is down");
    await expect(run()).rejects.toThrow("EVE Ref is down");
    latest = { observedAt: new Date("2025-06-01T00:00:00Z"), source: "everef" };
    await expect(run()).rejects.toThrow("EVE Ref is down");
    expect(pollEsi).not.toHaveBeenCalled();
  });
});
