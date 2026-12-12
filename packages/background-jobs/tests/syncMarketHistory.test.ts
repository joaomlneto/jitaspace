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
import type { MarketHistoryFile } from "../helpers/everefMarketHistory";
import type { syncEveRefMarketHistory as Job } from "../jobs/scrape/everef/syncMarketHistory";

// @swc/jest doesn't hoist jest.mock, so the state the factories close over is
// declared first and the job is imported lazily in beforeAll.
let files: MarketHistoryFile[];
let imported: Map<string, string | null>;
const fetched: string[] = [];
const stored: string[] = [];
jest.mock("../db", () => ({ prisma: {} }));
jest.mock("../helpers/everefMarketHistory.ts", () => ({
  listMarketHistoryFiles: () => Promise.resolve(files),
  loadImportedMarketHistoryFiles: () => Promise.resolve(imported),
  fetchMarketHistoryFile: (file: MarketHistoryFile) => {
    fetched.push(file.url);
    return Promise.resolve({ typeIds: ["34", "35"] });
  },
  storeMarketHistoryFile: (_prisma: unknown, file: MarketHistoryFile) => {
    stored.push(file.url);
    return Promise.resolve(1);
  },
}));

let job: typeof Job;
beforeAll(async () => {
  ({ syncEveRefMarketHistory: job } =
    await import("../jobs/scrape/everef/syncMarketHistory"));
});

const info = jest.fn();
const ctx = { payload: {}, logger: { info } } as unknown as JobContext;

beforeEach(() => {
  jest.clearAllMocks();
  fetched.length = 0;
  stored.length = 0;
  files = [
    { url: "https://e.test/c", etag: "c2" },
    { url: "https://e.test/b", etag: "b1" },
    { url: "https://e.test/a", etag: "a1" },
  ];
  imported = new Map();
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe("everef-sync-market-history", () => {
  it("imports every file on its first run, newest first", async () => {
    await expect(job.handler(ctx)).resolves.toEqual({
      files: 3,
      imported: 3,
      remaining: 0,
      rows: 6,
      written: 3,
    });
    expect(stored).toEqual([
      "https://e.test/c",
      "https://e.test/b",
      "https://e.test/a",
    ]);
  });

  it("imports only new files and those EVE Ref has rewritten", async () => {
    imported = new Map([
      ["https://e.test/c", "c1"],
      ["https://e.test/b", "b1"],
    ]);
    await expect(job.handler(ctx)).resolves.toMatchObject({
      imported: 2,
      remaining: 0,
    });
    expect(fetched).toEqual(["https://e.test/c", "https://e.test/a"]);
  });

  it("stops when its budget runs out and leaves the rest to the next run", async () => {
    const start = Date.now();
    let calls = 0;
    // The deadline is read first; the budget is spent after one file.
    jest
      .spyOn(Date, "now")
      .mockImplementation(() => start + (calls++ < 2 ? 0 : 41 * 60_000));
    await expect(job.handler(ctx)).resolves.toMatchObject({
      imported: 1,
      remaining: 2,
    });
    expect(stored).toEqual(["https://e.test/c"]);
  });
});
