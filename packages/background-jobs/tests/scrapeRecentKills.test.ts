import {
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";
import { AxiosError } from "axios";

import type { scrapeZkillboardRecentKills as ScrapeRecentKills } from "../jobs/scrape/zkillboard/scrapeRecentKills";

// @swc/jest doesn't hoist jest.mock, so the mock fns are declared first and the
// factories close over them; the job is imported lazily in beforeAll (after the
// mocks register). Everything the job touches outside its own logic — Redis,
// Prisma, Discord, the entity resolver and the zKillboard client — is stubbed,
// so what is under test is how the feed is followed and the reference filter.

const CURSOR_KEY = "zkillboard:r2z2:next-sequence";
const FAILURE_KEY = "zkillboard:r2z2:batch-failures";
const PAUSED_KEY = "zkillboard:r2z2:paused";
const HEAD_CHECKED_KEY = "zkillboard:r2z2:head-checked";
const SKIPPED_KEY = "zkillboard:r2z2:skipped-ranges";

let store: Map<string, string>;
let lists: Map<string, string[]>;
let expiries: Map<string, number>;

const redis = {
  get: jest.fn((key: string) => Promise.resolve(store.get(key) ?? null)),
  set: jest.fn(
    (
      key: string,
      value: string,
      options?: { condition?: "NX"; expiration?: { value: number } },
    ) => {
      if (options?.condition === "NX" && store.has(key)) {
        return Promise.resolve(null);
      }
      store.set(key, value);
      if (options?.expiration) expiries.set(key, options.expiration.value);
      return Promise.resolve("OK");
    },
  ),
  del: jest.fn((key: string) => Promise.resolve(store.delete(key) ? 1 : 0)),
  lPush: jest.fn((key: string, value: string) => {
    const list = lists.get(key) ?? [];
    list.unshift(value);
    lists.set(key, list);
    return Promise.resolve(list.length);
  }),
  lTrim: jest.fn(() => Promise.resolve("OK")),
};

const createCorpAndItsRefRecords = jest.fn(() => Promise.resolve(undefined));
const postUpdateCard = jest.fn((_card: unknown) => Promise.resolve(undefined));

const createMany = {
  killmail: jest.fn((args: unknown) => args),
  victim: jest.fn((args: unknown) => args),
  attacker: jest.fn((args: unknown) => args),
  items: jest.fn((args: unknown) => args),
};
const transaction = jest.fn((ops: unknown[]) => Promise.resolve(ops));
const getEphemeralKillmail = jest.fn<(sequence: number) => Promise<unknown>>();
const getEphemeralSequence = jest.fn<() => Promise<unknown>>();
const knownTypeIds = new Set<number>();
const knownSolarSystemIds = new Set<number>();
const knownMoonIds = new Set<number>();

const prisma = {
  $transaction: transaction,
  killmail: { createMany: createMany.killmail },
  killmailVictim: { createMany: createMany.victim },
  killmailAttacker: { createMany: createMany.attacker },
  killmailVictimItems: { createMany: createMany.items },
  type: {
    findMany: jest.fn((args: { where: { typeId: { in: number[] } } }) =>
      Promise.resolve(
        args.where.typeId.in
          .filter((id) => knownTypeIds.has(id))
          .map((typeId) => ({ typeId })),
      ),
    ),
  },
  solarSystem: {
    findMany: jest.fn((args: { where: { solarSystemId: { in: number[] } } }) =>
      Promise.resolve(
        args.where.solarSystemId.in
          .filter((id) => knownSolarSystemIds.has(id))
          .map((solarSystemId) => ({ solarSystemId })),
      ),
    ),
  },
  moon: {
    findMany: jest.fn((args: { where: { moonId: { in: number[] } } }) =>
      Promise.resolve(
        args.where.moonId.in
          .filter((id) => knownMoonIds.has(id))
          .map((moonId) => ({ moonId })),
      ),
    ),
  },
};

jest.mock("../kv", () => ({ getRedis: () => Promise.resolve(redis) }));
jest.mock("../db", () => ({ prisma }));
jest.mock("../discord", () => ({ postUpdateCard }));
jest.mock("@jitaspace/zkillboard-client", () => ({
  getEphemeralKillmail,
  getEphemeralSequence,
}));
jest.mock("../helpers/createCorpAndItsRefs.ts", () => ({
  createCorpAndItsRefRecords,
}));

let scrapeZkillboardRecentKills: typeof ScrapeRecentKills;

beforeAll(async () => {
  ({ scrapeZkillboardRecentKills } =
    await import("../jobs/scrape/zkillboard/scrapeRecentKills"));
});

/** A minimal but schema-shaped R2Z2 package for `sequence`. */
const packageAt = (
  sequence: number,
  {
    shipTypeId = 670,
    itemTypeId = 21898,
    weaponTypeId = 2488,
    solarSystemId = 30001403,
  } = {},
) => ({
  killmail_id: 137000000 + sequence,
  hash: `hash-${sequence}`,
  sequence_id: sequence,
  uploaded_at: 0,
  esi: {
    killmail_id: 137000000 + sequence,
    killmail_time: "2026-08-20T20:06:08Z",
    solar_system_id: solarSystemId,
    victim: {
      character_id: 2124562369,
      corporation_id: 98000001,
      ship_type_id: shipTypeId,
      damage_taken: 2460,
      position: { x: 1, y: 2, z: 3 },
      items: [
        {
          flag: 5,
          item_type_id: itemTypeId,
          quantity_dropped: 7,
          singleton: 0,
        },
      ],
    },
    attackers: [
      {
        character_id: 95000001,
        corporation_id: 98000002,
        ship_type_id: 11365,
        weapon_type_id: weaponTypeId,
        damage_done: 2460,
        final_blow: true,
        security_status: 4.2,
      },
    ],
  },
  zkb: { locationID: 40330952, hash: `hash-${sequence}` },
});

/** What axios throws for a response outside the 2xx range. */
const httpError = (status: number, headers: Record<string, string> = {}) =>
  new AxiosError(`status ${status}`, undefined, undefined, undefined, {
    status,
    headers,
  } as never);

/**
 * Drive one run against a fake feed. `feed` maps a sequence number to its
 * package; anything absent 404s, exactly like the real one. `unstorable` lists
 * the sequences whose insert fails, or "all" for a database that is down.
 */
const run = async ({
  latest = 0,
  feed,
  unstorable = [],
}: {
  latest?: number;
  feed: Map<number, unknown>;
  unstorable?: number[] | "all";
}) => {
  transaction.mockImplementation((ops: unknown[]) => {
    const { data } = ops[0] as { data: { killmailId: bigint }[] };
    const fails =
      unstorable === "all" ||
      data.some(({ killmailId }) =>
        unstorable.includes(Number(killmailId) - 137000000),
      );
    return fails
      ? Promise.reject(new Error("foreign key violation"))
      : Promise.resolve(ops);
  });
  getEphemeralSequence.mockResolvedValue({ data: { sequence: latest } });
  getEphemeralKillmail.mockImplementation((sequence) => {
    const data = feed.get(sequence);
    if (data instanceof Error) return Promise.reject(data);
    return data ? Promise.resolve({ data }) : Promise.reject(httpError(404));
  });

  const ctx = {
    payload: {},
    attempt: 1,
    logger: {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    },
    send: jest.fn(),
    invoke: jest.fn(),
    run: (_name: string, fn: () => unknown) => fn(),
    sleep: jest.fn(),
  } as unknown as Parameters<typeof scrapeZkillboardRecentKills.handler>[0];

  return scrapeZkillboardRecentKills.handler(ctx);
};

const cursor = () => store.get(CURSOR_KEY);
const skipped = () =>
  (lists.get(SKIPPED_KEY) ?? []).map(
    (entry) => JSON.parse(entry) as Record<string, string>,
  );

const feedOf = (...sequences: number[]) =>
  new Map<number, unknown>(
    sequences.map((sequence) => [sequence, packageAt(sequence)]),
  );
const requested = () =>
  getEphemeralKillmail.mock.calls.map(([sequence]) => sequence);

beforeEach(() => {
  // The pause between requests is real time the tests do not need to spend.
  jest.spyOn(global, "setTimeout").mockImplementation(((fn: () => void) => {
    fn();
    return 0;
  }) as never);
  store = new Map([[CURSOR_KEY, "100"]]);
  lists = new Map();
  expiries = new Map();
  knownTypeIds.clear();
  knownSolarSystemIds.clear();
  knownMoonIds.clear();
  [670, 21898, 2488, 11365].forEach((id) => knownTypeIds.add(id));
  knownSolarSystemIds.add(30001403);
});

describe("scrape-zkillboard-recent-kills — following the feed", () => {
  it("runs every minute, one run at a time", () => {
    expect(scrapeZkillboardRecentKills.trigger).toEqual({
      type: "cron",
      cron: "TZ=UTC * * * * *",
    });
    expect(scrapeZkillboardRecentKills.singleton).toBe(true);
  });

  it("stores everything up to the end of the feed, then pauses", async () => {
    const result = await run({ feed: feedOf(100, 101, 102) });

    expect(result).toEqual({ processed: 3, nextSequence: 103 });
    expect(cursor()).toBe("103");
    // One 404, and no read of sequence.json: zKillboard blocks IPs for both.
    expect(requested()).toEqual([100, 101, 102, 103]);
    expect(getEphemeralSequence).not.toHaveBeenCalled();
    expect(expiries.get(PAUSED_KEY)).toBeGreaterThanOrEqual(6);
  });

  it("goes through several batches in one run when it is behind", async () => {
    const sequences = Array.from({ length: 250 }, (_, i) => 100 + i);

    const result = await run({ feed: feedOf(...sequences) });

    expect(result).toEqual({ processed: 250, nextSequence: 350 });
    expect(transaction).toHaveBeenCalledTimes(3);
  });

  it("stops starting batches once its time is up", async () => {
    const start = Date.now();
    jest
      .spyOn(Date, "now")
      .mockReturnValueOnce(start)
      .mockReturnValueOnce(start)
      .mockReturnValue(start + 60_000);
    const sequences = Array.from({ length: 250 }, (_, i) => 100 + i);

    const result = await run({ feed: feedOf(...sequences) });

    expect(result).toEqual({ processed: 100, nextSequence: 200 });
    expect(cursor()).toBe("200");
  });

  it("sends nothing while paused", async () => {
    store.set(PAUSED_KEY, "1");

    const result = await run({ feed: feedOf(100) });

    expect(result).toEqual({ processed: 0, paused: true });
    expect(getEphemeralKillmail).not.toHaveBeenCalled();
  });

  it("starts near the head of the feed the first time, and remembers where", async () => {
    store.delete(CURSOR_KEY);

    await expect(
      run({ latest: 500, feed: feedOf(500), unstorable: "all" }),
    ).rejects.toThrow("foreign key violation");

    expect(cursor()).toBe("500");
  });

  it("passes over a payload that is not a killmail", async () => {
    const feed = feedOf(101);
    feed.set(100, { sequence_id: 100 });

    const result = await run({ feed });

    expect(result).toEqual({ processed: 1, nextSequence: 102 });
  });
});

describe("scrape-zkillboard-recent-kills — missing files", () => {
  it("resumes at the oldest file still available after a long outage", async () => {
    const available = Array.from({ length: 30 }, (_, i) => 4_321 + i);

    const result = await run({ latest: 4_350, feed: feedOf(...available) });

    expect(result).toEqual({ processed: 30, nextSequence: 4_351 });
    expect(skipped()).toEqual([
      expect.objectContaining({
        from: "100",
        to: "4320",
        reason: "missing from the feed",
      }),
    ]);
    // Finding the boundary takes a handful of requests, not thousands.
    expect(requested().length - available.length).toBeLessThan(20);
  });

  it("steps over a single hole without losing what follows it", async () => {
    const result = await run({ latest: 103, feed: feedOf(101, 102, 103) });

    expect(result).toEqual({ processed: 3, nextSequence: 104 });
    expect(skipped()).toEqual([
      expect.objectContaining({ from: "100", to: "100", count: "1" }),
    ]);
  });

  it("waits at the end of the feed, where sequence.json lags behind", async () => {
    const result = await run({ latest: 70, feed: new Map() });

    expect(result).toEqual({ processed: 0, nextSequence: 100 });
    expect(cursor()).toBe("100");
    expect(skipped()).toHaveLength(0);
  });

  it("does not read sequence.json again within a few minutes", async () => {
    await run({ latest: 70, feed: new Map() });
    store.delete(PAUSED_KEY);
    await run({ latest: 70, feed: new Map() });

    expect(getEphemeralSequence).toHaveBeenCalledTimes(1);
    expect(expiries.get(HEAD_CHECKED_KEY)).toBeGreaterThanOrEqual(300);
  });
});

describe("scrape-zkillboard-recent-kills — being blocked", () => {
  it("stops for as long as zKillboard says", async () => {
    const feed = feedOf(100);
    feed.set(100, httpError(429, { "retry-after": "120" }));

    const result = await run({ feed });

    expect(result).toEqual({ processed: 0, paused: true });
    expect(requested()).toEqual([100]);
    expect(expiries.get(PAUSED_KEY)).toBe(120);
    expect(cursor()).toBe("100");
    expect(postUpdateCard).toHaveBeenCalledWith(
      expect.objectContaining({ status: "rate_limited" }),
    );
  });

  it.each([429, 403])("backs off for a while on a bare %i", async (status) => {
    const feed = new Map<number, unknown>([[100, httpError(status)]]);

    await run({ feed });

    expect(expiries.get(PAUSED_KEY)).toBeGreaterThanOrEqual(600);
  });

  it("fails the run on any other error, leaving the cursor in place", async () => {
    const feed = feedOf(100);
    feed.set(101, httpError(500));

    await expect(run({ feed })).rejects.toThrow("status 500");

    expect(cursor()).toBe("100");
    expect(store.has(PAUSED_KEY)).toBe(false);
  });
});

describe("scrape-zkillboard-recent-kills — batch failures", () => {
  const failingRun = (unstorable: number[] | "all") =>
    run({ feed: feedOf(100, 101, 102), unstorable });

  it("retries a failing batch rather than skipping it immediately", async () => {
    await expect(failingRun([101])).rejects.toThrow("foreign key violation");

    expect(cursor()).toBe("100");
    expect(store.get(FAILURE_KEY)).toBe("100:1");
    expect(skipped()).toHaveLength(0);
  });

  it("skips only the killmail that cannot be stored", async () => {
    await expect(failingRun([101])).rejects.toThrow();
    await expect(failingRun([101])).rejects.toThrow();

    const result = await failingRun([101]);

    expect(result).toEqual({ processed: 2, nextSequence: 103 });
    expect(cursor()).toBe("103");
    expect(store.get(FAILURE_KEY)).toBeUndefined();
    expect(skipped()).toEqual([
      expect.objectContaining({
        from: "101",
        to: "101",
        reason: "foreign key violation",
      }),
    ]);
  });

  it("skips nothing while the database is down, however long that lasts", async () => {
    for (let attempt = 0; attempt < 10; attempt++) {
      await expect(failingRun("all")).rejects.toThrow("foreign key violation");
    }

    expect(cursor()).toBe("100");
    expect(skipped()).toHaveLength(0);

    expect(await failingRun([])).toMatchObject({ processed: 3 });
  });

  it("does not carry a failure count across to a different batch", async () => {
    await expect(failingRun("all")).rejects.toThrow();
    expect(store.get(FAILURE_KEY)).toBe("100:1");

    store.set(CURSOR_KEY, "200");
    await expect(
      run({ feed: feedOf(200), unstorable: "all" }),
    ).rejects.toThrow();

    expect(store.get(FAILURE_KEY)).toBe("200:1");
  });

  it("clears the failure count after a successful run", async () => {
    await expect(failingRun("all")).rejects.toThrow();

    await failingRun([]);

    expect(store.get(FAILURE_KEY)).toBeUndefined();
    expect(cursor()).toBe("103");
  });
});

describe("scrape-zkillboard-recent-kills — unresolvable references", () => {
  const dataOf = (mock: { mock: { calls: unknown[][] } }) =>
    (mock.mock.calls[0]?.[0] as { data: Record<string, unknown>[] }).data;

  it("drops a killmail whose victim ship type the SDE has not delivered", async () => {
    const feed = new Map<number, unknown>([
      [100, packageAt(100, { shipTypeId: 999999 })],
      [101, packageAt(101)],
    ]);

    const result = await run({ latest: 102, feed });

    expect(result).toMatchObject({ processed: 1 });
    expect(dataOf(createMany.killmail)).toEqual([
      expect.objectContaining({ killmailId: 137000101n }),
    ]);
    // The dropped killmail takes its children with it — no orphans.
    expect(dataOf(createMany.victim)).toHaveLength(1);
    expect(dataOf(createMany.items)).toHaveLength(1);
    expect(cursor()).toBe("102");
  });

  it("drops a killmail whose item type is unknown", async () => {
    const feed = new Map<number, unknown>([
      [100, packageAt(100, { itemTypeId: 999999 })],
    ]);

    const result = await run({ latest: 101, feed });

    expect(result).toMatchObject({ processed: 0 });
  });

  it("nulls an unknown attacker weapon rather than dropping the killmail", async () => {
    const feed = new Map<number, unknown>([
      [100, packageAt(100, { weaponTypeId: 999999 })],
    ]);

    const result = await run({ latest: 101, feed });

    expect(result).toMatchObject({ processed: 1 });
    expect(dataOf(createMany.attacker)).toEqual([
      expect.objectContaining({ weaponTypeId: null, shipTypeId: 11365 }),
    ]);
  });

  it("drops a killmail in a solar system the database does not have", async () => {
    knownSolarSystemIds.clear();
    const feed = new Map<number, unknown>([[100, packageAt(100)]]);

    const result = await run({ latest: 101, feed });

    expect(result).toMatchObject({ processed: 0 });
  });

  it("writes all four tables in one transaction", async () => {
    const feed = new Map<number, unknown>([[100, packageAt(100)]]);

    await run({ latest: 101, feed });

    expect(transaction).toHaveBeenCalledTimes(1);
    expect(transaction.mock.calls[0]?.[0]).toHaveLength(4);
  });
});
