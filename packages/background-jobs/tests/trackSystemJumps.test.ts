import {
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type { JobContext } from "../core";
import type * as SystemActivity from "../helpers/systemActivity";
import type { BackfillSystemActivityPayload } from "../helpers/trackSystemActivity";
import type * as Jumps from "../jobs/scrape/esi/trackSystemJumps";
import type * as Backfill from "../jobs/scrape/everef/backfillSystemJumps";

// @swc/jest doesn't hoist jest.mock, so the state the factories close over is
// declared first and the jobs are imported lazily in beforeAll. ESI, EVE Ref
// and the database are stubbed.
let esi: { data: unknown; headers: Record<string, unknown> };
jest.mock("@jitaspace/esi-client", () => ({
  ...jest.requireActual<object>("@jitaspace/esi-client"),
  getUniverseSystemJumps: () => Promise.resolve(esi),
}));

let remaining = 0;
let skippedRows = 0;
const importFromEveRef = jest.fn((..._args: unknown[]) =>
  Promise.resolve({
    imported: 3,
    alreadyHeld: 1,
    archivedErrors: 0,
    skippedRows,
    unknownSystemIds: skippedRows > 0 ? [30099999] : [],
    after: "2019",
    remaining,
  }),
);
jest.mock("../helpers/systemActivity.ts", () => ({
  ...jest.requireActual<typeof SystemActivity>("../helpers/systemActivity.ts"),
  importEveRefSystemActivity: importFromEveRef,
}));

const createMany = jest.fn((..._args: unknown[]) =>
  Promise.resolve({ count: 2 }),
);
const groupBy = jest.fn((..._args: unknown[]) =>
  Promise.resolve([
    {
      observedAt: new Date("2026-12-12T11:52:21Z"),
      _count: { _all: 2 },
      _sum: { shipJumps: 3326 },
    },
  ]),
);
let solarSystemIds: number[];
const findMany = jest.fn((..._args: unknown[]) =>
  Promise.resolve(solarSystemIds.map((solarSystemId) => ({ solarSystemId }))),
);
const db = {
  solarSystem: { findMany },
  solarSystemJumps: { createMany, groupBy },
};
jest.mock("../db", () => ({ prisma: db }));

let job: typeof Jumps.trackSystemJumps;
let store: typeof Jumps.SYSTEM_JUMPS;
let backfill: typeof Backfill.backfillEveRefSystemJumps;
let bulkInsert: typeof Backfill.insertSystemJumps;
beforeAll(async () => {
  ({ trackSystemJumps: job, SYSTEM_JUMPS: store } =
    await import("../jobs/scrape/esi/trackSystemJumps"));
  ({ backfillEveRefSystemJumps: backfill, insertSystemJumps: bulkInsert } =
    await import("../jobs/scrape/everef/backfillSystemJumps"));
});

const logger = { info: jest.fn(), warn: jest.fn() };
const ctx = { payload: {}, logger } as unknown as JobContext<
  Record<string, never>
>;
const observedAt = new Date("2026-12-12T11:52:21Z");

beforeEach(() => {
  jest.clearAllMocks();
  remaining = 0;
  skippedRows = 0;
  solarSystemIds = [30000142, 30002187];
  esi = {
    data: [
      { system_id: 30000142, ship_jumps: 2526 },
      { system_id: 30002187, ship_jumps: 800 },
    ],
    headers: { "last-modified": "Sat, 12 Dec 2026 11:52:21 GMT" },
  };
});

describe("esi-track-system-jumps", () => {
  it("stores ESI's reading at its Last-Modified", async () => {
    await expect(job.handler(ctx)).resolves.toEqual({
      stats: {
        observedAt: "2026-12-12T11:52:21.000Z",
        systems: 2,
        stored: 2,
        skipped: 0,
      },
    });
    expect(createMany).toHaveBeenCalledWith({
      data: [
        { observedAt, solarSystemId: 30000142, shipJumps: 2526 },
        { observedAt, solarSystemId: 30002187, shipJumps: 800 },
      ],
      skipDuplicates: true,
    });
    expect(findMany).toHaveBeenCalledWith({ select: { solarSystemId: true } });
    expect(logger.warn).not.toHaveBeenCalled();
    expect(importFromEveRef).not.toHaveBeenCalled();
  });

  it("leaves out a system the database does not hold yet, and names it", async () => {
    solarSystemIds = [30000142];
    await expect(job.handler(ctx)).resolves.toMatchObject({
      stats: { systems: 2, skipped: 1 },
    });
    expect(createMany).toHaveBeenCalledWith({
      data: [{ observedAt, solarSystemId: 30000142, shipJumps: 2526 }],
      skipDuplicates: true,
    });
    expect(logger.warn).toHaveBeenCalledWith(expect.any(String), {
      unknownSystemIds: [30002187],
    });
  });

  it("fails on a response that lists no systems, or is not a list", async () => {
    esi.data = [];
    await expect(job.handler(ctx)).rejects.toThrow(/no system-jumps/);
    esi.data = { error: "Timeout contacting tranquility" };
    await expect(job.handler(ctx)).rejects.toThrow(/no system-jumps/);
    expect(createMany).not.toHaveBeenCalled();
  });
});

describe("the system jumps store", () => {
  it("sums each stored reading", async () => {
    const after = new Date("2026-12-12T00:00:00Z");
    const upTo = new Date("2026-12-13T00:00:00Z");
    await expect(store.readings(db as never, after, upTo)).resolves.toEqual([
      { observedAt, systems: 2, total: 3326 },
    ]);
    expect(groupBy).toHaveBeenCalledWith({
      by: ["observedAt"],
      where: { observedAt: { gt: after, lte: upTo } },
      _count: { _all: true },
      _sum: { shipJumps: true },
    });
  });
});

describe("backfill-everef-system-jumps", () => {
  const send = jest.fn((..._args: unknown[]) => Promise.resolve());
  const run = (payload: BackfillSystemActivityPayload) =>
    backfill.handler({
      payload,
      logger,
      send,
    } as unknown as JobContext<BackfillSystemActivityPayload>);

  it("imports for its budget and stops once the archive is in", async () => {
    const before = Date.now();
    await expect(run({})).resolves.toMatchObject({ imported: 3 });
    expect(importFromEveRef.mock.calls[0]?.[2]).toBe(bulkInsert);
    const deadline = importFromEveRef.mock.calls[0]?.[3] as number;
    expect(deadline).toBeGreaterThanOrEqual(before + 45 * 60_000);
    expect(importFromEveRef.mock.calls[0]?.[4]).toBeUndefined();
    expect(send).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("carries on after the part its payload names", async () => {
    await run({ after: "2018" });
    expect(importFromEveRef.mock.calls[0]?.[4]).toBe("2018");
  });

  it("triggers itself to carry on after its last part while parts remain", async () => {
    remaining = 4;
    await run({ budgetMinutes: 10, after: "2017" });
    expect(send).toHaveBeenCalledWith("backfill-everef-system-jumps", {
      budgetMinutes: 10,
      after: "2019",
    });
  });

  it("logs the systems it left out", async () => {
    skippedRows = 2;
    await run({});
    expect(logger.warn).toHaveBeenCalledWith(expect.any(String), {
      skippedRows: 2,
      unknownSystemIds: [30099999],
    });
  });

  it("inserts a reading as one statement of arrays", async () => {
    const executeRaw = jest.fn((..._args: unknown[]) => Promise.resolve(2));
    await bulkInsert({ $executeRaw: executeRaw } as never, [
      { observedAt, solarSystemId: 30000142, shipJumps: 2526 },
      { observedAt, solarSystemId: 30002187, shipJumps: 800 },
    ]);
    // Tagged template: [strings, ...values].
    expect(executeRaw.mock.calls[0]?.slice(1)).toEqual([
      observedAt,
      [30000142, 30002187],
      [2526, 800],
    ]);
  });
});
