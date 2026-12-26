import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type { JobContext } from "../core";
import type * as Helpers from "../helpers/everefMarketHistory";
import type {
  MarketHistoryFile,
  MarketHistoryRows,
} from "../helpers/everefMarketHistory";
import type {
  BackfillEveRefMarketHistoryPayload,
  backfillEveRefMarketHistory as Job,
} from "../jobs/scrape/everef/backfillMarketHistory";

// @swc/jest doesn't hoist jest.mock, so the state the factories close over is
// declared first and the job is imported lazily in beforeAll. EVE Ref and the
// database are stubbed; the filtering of unknown ids is the real one.
let files: MarketHistoryFile[];
const fetched: string[] = [];
const stored: MarketHistoryRows[] = [];
/** Types the SDE does not have. */
let unlistedTypes: Set<number>;
const ensured: number[][] = [];
const placeholders: number[][] = [];
jest.mock("../db", () => ({ prisma: {} }));
jest.mock("../helpers/everefMarketHistory.ts", () => ({
  ...jest.requireActual<typeof Helpers>("../helpers/everefMarketHistory.ts"),
  listMarketHistoryFiles: () => Promise.resolve(files),
  loadMarketHistoryParents: () =>
    Promise.resolve({
      typeIds: new Set([34, 35]),
      regionIds: new Set([10000002]),
    }),
  // Tritanium in The Forge, a type CCP never shipped, and Pyerite in a region
  // that does not exist.
  fetchMarketHistoryFile: (file: MarketHistoryFile) => {
    fetched.push(file.url);
    const column = (value: string) => [value, value, value];
    return Promise.resolve({
      typeIds: ["34", "99999999", "35"],
      regionIds: ["10000002", "10000002", "19999999"],
      dates: column(file.date),
      orderCounts: column("1"),
      averages: column("1.00"),
      highests: column("1.00"),
      lowests: column("1.00"),
      volumes: column("5"),
    });
  },
  storeMarketHistoryFile: (_prisma: unknown, rows: MarketHistoryRows) => {
    stored.push(rows);
    return Promise.resolve(rows.typeIds.length);
  },
}));
jest.mock("../helpers/staticReferences.ts", () => ({
  ensureStaticRows: (_table: string, ids: number[]) => {
    if (ids.length > 0) ensured.push(ids);
    return Promise.resolve(
      new Set(ids.filter((typeId) => unlistedTypes.has(typeId))),
    );
  },
  createPlaceholderTypes: (ids: Set<number>) => {
    if (ids.size > 0) placeholders.push([...ids]);
    return Promise.resolve();
  },
}));

let job: typeof Job;
beforeAll(async () => {
  ({ backfillEveRefMarketHistory: job } =
    await import("../jobs/scrape/everef/backfillMarketHistory"));
});

const info = jest.fn();
const warn = jest.fn();
const send = jest.fn((..._args: unknown[]) => Promise.resolve());
const run = (payload: BackfillEveRefMarketHistoryPayload = {}) =>
  job.handler({
    payload,
    logger: { info, warn },
    send,
  } as unknown as JobContext<BackfillEveRefMarketHistoryPayload>);

beforeEach(() => {
  jest.clearAllMocks();
  fetched.length = 0;
  stored.length = 0;
  ensured.length = 0;
  placeholders.length = 0;
  unlistedTypes = new Set([99999999]);
  files = [
    { url: "https://e.test/a", date: "2003-10-01" },
    { url: "https://e.test/b", date: "2003-10-02" },
    { url: "https://e.test/c", date: "2003-10-03" },
  ];
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe("backfill-everef-market-history", () => {
  it("imports every file, oldest first, and stops", async () => {
    await expect(run()).resolves.toEqual({
      files: 3,
      imported: 3,
      remaining: 0,
      after: "2003-10-03",
      rows: 9,
      written: 6,
      skipped: 3,
      placeholderTypes: 1,
      unknownTypeIds: [99999999],
      unknownRegionIds: [19999999],
    });
    expect(fetched).toEqual([
      "https://e.test/a",
      "https://e.test/b",
      "https://e.test/c",
    ]);
    expect(send).not.toHaveBeenCalled();
  });

  it("creates a placeholder for an unknown type once and keeps its rows, but skips an unknown region", async () => {
    await run();
    expect(ensured).toEqual([[99999999]]);
    expect(placeholders).toEqual([[99999999]]);
    expect(stored[0]).toEqual({
      typeIds: ["34", "99999999"],
      regionIds: ["10000002", "10000002"],
      dates: ["2003-10-01", "2003-10-01"],
      orderCounts: ["1", "1"],
      averages: ["1.00", "1.00"],
      highests: ["1.00", "1.00"],
      lowests: ["1.00", "1.00"],
      volumes: ["5", "5"],
    });
    expect(warn).toHaveBeenCalledWith(expect.any(String), {
      placeholderTypes: 1,
      unknownTypeIds: [99999999],
    });
    expect(warn).toHaveBeenCalledWith(expect.any(String), {
      skipped: 3,
      unknownRegionIds: [19999999],
    });
  });

  it("needs no placeholder for a type the SDE has, and creates it once", async () => {
    unlistedTypes = new Set();
    await expect(run()).resolves.toMatchObject({
      written: 6,
      placeholderTypes: 0,
      unknownTypeIds: [99999999],
    });
    expect(ensured).toEqual([[99999999]]);
    expect(placeholders).toEqual([]);
  });

  it("carries on after the day its payload names", async () => {
    await expect(run({ after: "2003-10-01" })).resolves.toMatchObject({
      imported: 2,
      remaining: 0,
      after: "2003-10-03",
    });
    expect(fetched).toEqual(["https://e.test/b", "https://e.test/c"]);
  });

  it("stores the same days again when retried with the same payload", async () => {
    await run({ after: "2003-10-01" });
    await run({ after: "2003-10-01" });
    // The insert leaves stored rows alone, so the second pass adds nothing.
    expect(fetched).toEqual([
      "https://e.test/b",
      "https://e.test/c",
      "https://e.test/b",
      "https://e.test/c",
    ]);
  });

  it("stops when its budget runs out and triggers itself after the last day stored", async () => {
    const start = Date.now();
    let calls = 0;
    // The deadline is read first; the budget is spent after one file.
    jest
      .spyOn(Date, "now")
      .mockImplementation(() => start + (calls++ < 2 ? 0 : 11 * 60_000));
    await expect(run({ budgetMinutes: 10 })).resolves.toMatchObject({
      imported: 1,
      remaining: 2,
      after: "2003-10-01",
    });
    expect(fetched).toEqual(["https://e.test/a"]);
    expect(send).toHaveBeenCalledWith("backfill-everef-market-history", {
      budgetMinutes: 10,
      after: "2003-10-01",
    });
  });

  it("works for 45 minutes by default", async () => {
    const start = Date.now();
    let calls = 0;
    jest
      .spyOn(Date, "now")
      .mockImplementation(() => start + (calls++ < 2 ? 0 : 44 * 60_000));
    await expect(run()).resolves.toMatchObject({ imported: 3, remaining: 0 });
  });
});
