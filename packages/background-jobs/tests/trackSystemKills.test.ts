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
import type {
  SystemActivitySnapshot,
  SystemActivityTx,
} from "../helpers/systemActivity";
import type * as Kills from "../jobs/scrape/esi/trackSystemKills";

// @swc/jest doesn't hoist jest.mock, so the state the factories close over is
// declared first and the job is imported lazily in beforeAll. ESI, EVE Ref and
// the database are stubbed.
let esi: { data: unknown; headers: Record<string, unknown> };
jest.mock("@jitaspace/esi-client", () => ({
  ...jest.requireActual<object>("@jitaspace/esi-client"),
  getUniverseSystemKills: () => Promise.resolve(esi),
}));

const recorded: SystemActivitySnapshot[] = [];
const importFromEveRef = jest.fn((..._args: unknown[]) =>
  Promise.resolve({ imported: 3, archivedErrors: 0, remaining: 1 }),
);
jest.mock("../helpers/systemActivity.ts", () => {
  const actual = jest.requireActual<typeof SystemActivity>(
    "../helpers/systemActivity.ts",
  );
  return {
    ...actual,
    recordEsiSystemActivity: (
      _prisma: unknown,
      _store: unknown,
      snapshot: SystemActivitySnapshot,
    ) => {
      recorded.push(snapshot);
      return Promise.resolve(true);
    },
    importEveRefSystemActivity: importFromEveRef,
  };
});

const findMany = jest.fn((..._args: unknown[]) => Promise.resolve([]));
jest.mock("../db", () => ({
  prisma: { solarSystemKillsSnapshot: { findMany } },
}));

let job: typeof Kills.trackSystemKills;
let store: typeof Kills.SYSTEM_KILLS;
beforeAll(async () => {
  ({ trackSystemKills: job, SYSTEM_KILLS: store } =
    await import("../jobs/scrape/esi/trackSystemKills"));
});

const ctx = {
  payload: {},
  logger: { info: jest.fn() },
} as unknown as JobContext<Record<string, never>>;

beforeEach(() => {
  jest.clearAllMocks();
  recorded.length = 0;
  esi = {
    data: [
      { system_id: 30000142, ship_kills: 3, npc_kills: 0, pod_kills: 1 },
      { system_id: 30002187, ship_kills: 0, npc_kills: 40, pod_kills: 0 },
    ],
    headers: { "last-modified": "Sat, 12 Dec 2026 11:52:21 GMT" },
  };
});

describe("esi-track-system-kills", () => {
  it("records ESI's reading at its Last-Modified, then imports from EVE Ref", async () => {
    const before = Date.now();
    await expect(job.handler(ctx)).resolves.toEqual({
      stats: {
        observedAt: "2026-12-12T11:52:21.000Z",
        recorded: true,
        systems: 2,
        everef: { imported: 3, archivedErrors: 0, remaining: 1 },
      },
    });
    expect(recorded).toEqual([
      {
        observedAt: new Date("2026-12-12T11:52:21Z"),
        source: "esi",
        systemIds: [30000142, 30002187],
        counts: [
          [3, 0],
          [0, 40],
          [1, 0],
        ],
      },
    ]);
    const deadline = importFromEveRef.mock.calls[0]?.[2] as number;
    expect(deadline).toBeGreaterThanOrEqual(before + 20 * 60_000);
  });

  it("fails on a response that lists no systems, or is not a list", async () => {
    esi.data = [];
    await expect(job.handler(ctx)).rejects.toThrow(/no system-kills/);
    esi.data = { error: "Timeout contacting tranquility" };
    await expect(job.handler(ctx)).rejects.toThrow(/no system-kills/);
    expect(recorded).toHaveLength(0);
    expect(importFromEveRef).not.toHaveBeenCalled();
  });
});

describe("the system kills store", () => {
  it("reads the snapshots of a stretch of time", async () => {
    const after = new Date("2026-12-12T00:00:00Z");
    const upTo = new Date("2026-12-13T00:00:00Z");
    await store.snapshots(
      { solarSystemKillsSnapshot: { findMany } } as never,
      after,
      upTo,
    );
    expect(findMany).toHaveBeenCalledWith({
      where: { observedAt: { gt: after, lte: upTo } },
      select: { observedAt: true, source: true },
    });
  });

  it("writes a snapshot's rows and the snapshot itself", async () => {
    const executeRaw = jest.fn((..._args: unknown[]) => Promise.resolve(2));
    const createMany = jest.fn((..._args: unknown[]) => Promise.resolve({}));
    const observedAt = new Date("2026-12-12T11:52:21Z");
    await store.insert(
      {
        $executeRaw: executeRaw,
        solarSystemKillsSnapshot: { createMany },
      } as unknown as SystemActivityTx,
      {
        observedAt,
        source: "everef",
        systemIds: [30000142, 30002187],
        counts: [
          [3, 0],
          [0, 40],
          [1, 0],
        ],
      },
    );
    // Tagged template: [strings, ...values].
    expect(executeRaw.mock.calls[0]?.slice(1)).toEqual([
      observedAt,
      [30000142, 30002187],
      [3, 0],
      [0, 40],
      [1, 0],
    ]);
    expect(createMany).toHaveBeenCalledWith({
      data: [{ observedAt, source: "everef", systemCount: 2 }],
      skipDuplicates: true,
    });
  });
});
