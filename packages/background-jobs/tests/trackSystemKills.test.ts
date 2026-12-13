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
import type * as Kills from "../jobs/scrape/esi/trackSystemKills";
import type * as Backfill from "../jobs/scrape/everef/backfillSystemKills";

// @swc/jest doesn't hoist jest.mock, so the state the factories close over is
// declared first and the jobs are imported lazily in beforeAll. ESI, EVE Ref
// and the database are stubbed.
let esi: { data: unknown; headers: Record<string, unknown> };
jest.mock("@jitaspace/esi-client", () => ({
  ...jest.requireActual<object>("@jitaspace/esi-client"),
  getUniverseSystemKills: () => Promise.resolve(esi),
}));

let remaining = 0;
const importFromEveRef = jest.fn((..._args: unknown[]) =>
  Promise.resolve({
    imported: 3,
    alreadyHeld: 1,
    archivedErrors: 0,
    skippedRows: 0,
    unknownSystemIds: [],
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
      _sum: { shipKills: 3, npcKills: 40, podKills: 1 },
    },
  ]),
);
let solarSystemIds: number[];
const findMany = jest.fn((..._args: unknown[]) =>
  Promise.resolve(solarSystemIds.map((solarSystemId) => ({ solarSystemId }))),
);
const db = {
  solarSystem: { findMany },
  solarSystemKills: { createMany, groupBy },
};
jest.mock("../db", () => ({ prisma: db }));

let job: typeof Kills.trackSystemKills;
let store: typeof Kills.SYSTEM_KILLS;
let backfill: typeof Backfill.backfillEveRefSystemKills;
let bulkInsert: typeof Backfill.insertSystemKills;
beforeAll(async () => {
  ({ trackSystemKills: job, SYSTEM_KILLS: store } =
    await import("../jobs/scrape/esi/trackSystemKills"));
  ({ backfillEveRefSystemKills: backfill, insertSystemKills: bulkInsert } =
    await import("../jobs/scrape/everef/backfillSystemKills"));
});

const logger = { info: jest.fn(), warn: jest.fn() };
const ctx = { payload: {}, logger } as unknown as JobContext<
  Record<string, never>
>;
const observedAt = new Date("2026-12-12T11:52:21Z");
const rows = [
  {
    observedAt,
    solarSystemId: 30000142,
    shipKills: 3,
    npcKills: 0,
    podKills: 1,
  },
  {
    observedAt,
    solarSystemId: 30002187,
    shipKills: 0,
    npcKills: 40,
    podKills: 0,
  },
];

beforeEach(() => {
  jest.clearAllMocks();
  remaining = 0;
  solarSystemIds = [30000142, 30002187];
  esi = {
    data: [
      { system_id: 30000142, ship_kills: 3, npc_kills: 0, pod_kills: 1 },
      { system_id: 30002187, ship_kills: 0, npc_kills: 40, pod_kills: 0 },
    ],
    headers: { "last-modified": "Sat, 12 Dec 2026 11:52:21 GMT" },
  };
});

describe("esi-track-system-kills", () => {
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
      data: rows,
      skipDuplicates: true,
    });
    expect(importFromEveRef).not.toHaveBeenCalled();
  });

  it("leaves out a system the database does not hold yet, and names it", async () => {
    solarSystemIds = [30002187];
    await expect(job.handler(ctx)).resolves.toMatchObject({
      stats: { systems: 2, skipped: 1 },
    });
    expect(createMany).toHaveBeenCalledWith({
      data: [rows[1]],
      skipDuplicates: true,
    });
    expect(logger.warn).toHaveBeenCalledWith(expect.any(String), {
      unknownSystemIds: [30000142],
    });
  });

  it("fails on a response that lists no systems, or is not a list", async () => {
    esi.data = [];
    await expect(job.handler(ctx)).rejects.toThrow(/no system-kills/);
    esi.data = { error: "Timeout contacting tranquility" };
    await expect(job.handler(ctx)).rejects.toThrow(/no system-kills/);
    expect(createMany).not.toHaveBeenCalled();
  });
});

describe("the system kills store", () => {
  it("totals a row's three counts", () => {
    expect(rows.map((row) => store.total(row))).toEqual([4, 40]);
  });

  it("sums each stored reading over all three counts", async () => {
    const after = new Date("2026-12-12T00:00:00Z");
    const upTo = new Date("2026-12-13T00:00:00Z");
    await expect(store.readings(db as never, after, upTo)).resolves.toEqual([
      { observedAt, systems: 2, total: 44 },
    ]);
    expect(groupBy).toHaveBeenCalledWith({
      by: ["observedAt"],
      where: { observedAt: { gt: after, lte: upTo } },
      _count: { _all: true },
      _sum: { shipKills: true, npcKills: true, podKills: true },
    });
  });
});

describe("backfill-everef-system-kills", () => {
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
    expect(importFromEveRef.mock.calls[0]?.[1]).toBe(store);
    expect(importFromEveRef.mock.calls[0]?.[2]).toBe(bulkInsert);
    const deadline = importFromEveRef.mock.calls[0]?.[3] as number;
    expect(deadline).toBeGreaterThanOrEqual(before + 45 * 60_000);
    expect(send).not.toHaveBeenCalled();
  });

  it("triggers itself to carry on after its last part while parts remain", async () => {
    remaining = 4;
    await run({ budgetMinutes: 10, after: "2017" });
    expect(importFromEveRef.mock.calls[0]?.[4]).toBe("2017");
    expect(send).toHaveBeenCalledWith("backfill-everef-system-kills", {
      budgetMinutes: 10,
      after: "2019",
    });
  });

  it("inserts a reading as one statement of arrays", async () => {
    const executeRaw = jest.fn((..._args: unknown[]) => Promise.resolve(2));
    await bulkInsert({ $executeRaw: executeRaw } as never, rows);
    // Tagged template: [strings, ...values].
    expect(executeRaw.mock.calls[0]?.slice(1)).toEqual([
      observedAt,
      [30000142, 30002187],
      [3, 0],
      [0, 40],
      [1, 0],
    ]);
  });
});
