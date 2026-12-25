import {
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type { JobContext } from "../core";
import type {
  discoverNewCharacters as DiscoverNewCharacters,
  DiscoverNewCharactersPayload,
} from "../jobs/scrape/esi/discoverNewCharacters";

// @swc/jest doesn't hoist jest.mock, so the mock fns are declared first and the
// factories close over them; the job is imported lazily in beforeAll. p-limit
// is ESM-only.
jest.mock("p-limit", () => ({
  __esModule: true,
  default: () => (fn: () => unknown) => fn(),
}));

/** ESI as seen by the job: an allocated ID maps to a character or to "deleted". */
let esi: Map<number, "deleted" | "bad-gateway" | { corporation_id: number }>;

const axios404 = (message: string) =>
  Object.assign(new Error("Request failed with status code 404"), {
    isAxiosError: true,
    response: { status: 404, data: { error: message } },
  });

const getCharactersDetail = jest.fn((characterId: number) => {
  const entry = esi.get(characterId);
  if (entry === undefined) return Promise.reject(axios404("Not Found"));
  if (entry === "deleted")
    return Promise.reject(axios404("Character has been deleted!"));
  if (entry === "bad-gateway")
    return Promise.reject(
      Object.assign(new Error("Request failed with status code 502"), {
        isAxiosError: true,
        response: { status: 502 },
      }),
    );
  return Promise.resolve({
    data: {
      birthday: "2026-12-13T13:18:26Z",
      bloodline_id: 2,
      corporation_id: entry.corporation_id,
      gender: "male",
      name: `Pilot ${characterId}`,
      race_id: 1,
      description: "",
      security_status: 0,
    },
  });
});

jest.mock("@jitaspace/esi-client", () => ({
  getCharactersDetail: (id: number) => getCharactersDetail(id),
}));

const createCorpAndItsRefRecords = jest.fn((_args: unknown) =>
  Promise.resolve(undefined),
);
jest.mock("../helpers/createCorpAndItsRefs.ts", () => ({
  createCorpAndItsRefRecords: (args: unknown) =>
    createCorpAndItsRefRecords(args),
}));

/** IDs in the database before the run, and the ones the run adds, in order. */
let database: Set<number>;
const stored: number[] = [];
const characterCreateMany = jest.fn(
  (args: { data: { characterId: number }[] }) => {
    stored.push(...args.data.map((c) => c.characterId));
    return Promise.resolve({ count: args.data.length });
  },
);

jest.mock("../db", () => ({
  prisma: {
    character: {
      aggregate: () =>
        Promise.resolve({
          _max: {
            characterId: database.size > 0 ? Math.max(...database) : null,
          },
        }),
      findMany: ({
        where,
      }: {
        where: { characterId: { gt: number; lte: number } };
      }) =>
        Promise.resolve(
          [...database]
            .filter(
              (id) => id > where.characterId.gt && id <= where.characterId.lte,
            )
            .map((characterId) => ({ characterId })),
        ),
      createMany: (args: { data: { characterId: number }[] }) =>
        characterCreateMany(args),
    },
  },
}));

let discoverNewCharacters: typeof DiscoverNewCharacters;

beforeAll(async () => {
  ({ discoverNewCharacters } =
    await import("../jobs/scrape/esi/discoverNewCharacters"));
});

interface RunResult {
  startedAfter: number;
  lastProbedId: number;
  reachedNewestCharacter: boolean;
  stats: { characters: { probed: number; added: number; deleted: number } };
}

const run = (payload: DiscoverNewCharactersPayload = {}) =>
  discoverNewCharacters.handler({
    payload,
    attempt: 1,
    logger: {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    },
    run: (_name: string, fn: () => Promise<unknown>) => fn(),
    sleep: () => Promise.resolve(),
    send: () => Promise.resolve(),
    invoke: () => Promise.reject(new Error("unused")),
  } as unknown as JobContext<DiscoverNewCharactersPayload>) as Promise<RunResult>;

const BASE = 2_124_918_000;

/** Allocates `count` characters on ESI, starting at `from`. */
const allocate = (from: number, count: number) => {
  for (let id = from; id < from + count; id++) {
    esi.set(id, { corporation_id: 1000045 });
  }
};

/** Fills the database with every ID from well below `highest` up to it. */
const storeUpTo = (highest: number) => {
  database = new Set(Array.from({ length: 300 }, (_, n) => highest - n));
};

const requestedIds = () => getCharactersDetail.mock.calls.map(([id]) => id);

beforeEach(() => {
  esi = new Map();
  storeUpTo(BASE);
  stored.length = 0;
  jest.clearAllMocks();
});

describe("discoverNewCharacters", () => {
  it("stores every character after the highest stored one and stops after 20 unknown IDs in a row", async () => {
    allocate(BASE + 1, 5);

    const result = await run();

    expect(stored).toEqual([1, 2, 3, 4, 5].map((n) => BASE + n));
    // Five characters, then exactly 20 free IDs; none of the stored ones.
    expect(requestedIds()).toEqual(
      Array.from({ length: 25 }, (_, n) => BASE + 1 + n),
    );
    expect(result).toMatchObject({
      startedAfter: BASE - 100,
      lastProbedId: BASE + 25,
      reachedNewestCharacter: true,
      stats: { characters: { probed: 25, added: 5, deleted: 0 } },
    });
    expect(createCorpAndItsRefRecords).toHaveBeenCalledWith(
      expect.objectContaining({
        missingCorporationIds: new Set([1000045]),
        missingBloodlineIds: new Set([2]),
        missingRaceIds: new Set([1]),
        missingFactionIds: new Set(),
      }),
    );
  });

  it("walks past an ID that was never used", async () => {
    allocate(BASE + 1, 5);
    esi.delete(BASE + 1);

    const result = await run();

    expect(stored).toEqual([2, 3, 4, 5].map((n) => BASE + n));
    expect(result.reachedNewestCharacter).toBe(true);
  });

  it("counts only consecutive unknown IDs towards the stop", async () => {
    // 19 unused IDs, a character, 19 more, a character, then 20: the last one
    // is out of reach.
    allocate(BASE + 20, 1);
    allocate(BASE + 40, 1);
    allocate(BASE + 61, 1);

    const result = await run();

    expect(stored).toEqual([BASE + 20, BASE + 40]);
    expect(result.lastProbedId).toBe(BASE + 60);
    expect(result.reachedNewestCharacter).toBe(true);
  });

  it("picks up characters missing just below the highest stored one", async () => {
    // Another job stored BASE first; BASE - 3 is an ID that was never used.
    for (const n of [1, 2, 3]) database.delete(BASE - n);
    allocate(BASE - 2, 2);

    const result = await run();

    expect(stored).toEqual([BASE - 2, BASE - 1]);
    expect(requestedIds().slice(0, 4)).toEqual(
      [-3, -2, -1, 1].map((n) => BASE + n),
    );
    expect(result.stats.characters).toEqual({
      probed: 23,
      added: 2,
      deleted: 0,
    });
  });

  it("doesn't stop at a long run of unused IDs below the highest stored one", async () => {
    for (let n = 1; n <= 30; n++) database.delete(BASE - n);
    allocate(BASE + 1, 1);

    const result = await run();

    expect(stored).toEqual([BASE + 1]);
    expect(result.reachedNewestCharacter).toBe(true);
  });

  it("costs 20 requests when no character was created since the last run", async () => {
    const result = await run();

    expect(getCharactersDetail).toHaveBeenCalledTimes(20);
    expect(characterCreateMany).not.toHaveBeenCalled();
    expect(result.stats.characters).toEqual({
      probed: 20,
      added: 0,
      deleted: 0,
    });
  });

  it("walks past a deleted character instead of taking it for the newest ID", async () => {
    allocate(BASE + 1, 3);
    esi.set(BASE + 2, "deleted");

    const result = await run();

    expect(stored).toEqual([BASE + 1, BASE + 3]);
    expect(result.reachedNewestCharacter).toBe(true);
    expect(result.stats.characters.deleted).toBe(1);
  });

  it("stops after maxProbes and saves in batches", async () => {
    allocate(BASE + 1, 250);

    const result = await run({ maxProbes: 230 });

    expect(stored).toHaveLength(230);
    expect(characterCreateMany).toHaveBeenCalledTimes(3); // 100 + 100 + 30
    expect(result.reachedNewestCharacter).toBe(false);
    expect(result.lastProbedId).toBe(BASE + 230);
  });

  it("keeps what it found when ESI fails part-way", async () => {
    allocate(BASE + 1, 3);
    esi.set(BASE + 3, "bad-gateway");

    await expect(run()).rejects.toThrow("502");
    expect(stored).toEqual([BASE + 1, BASE + 2]);
  });

  it("starts after afterCharacterId when one is given", async () => {
    database.clear();
    allocate(BASE + 100, 2);

    await run({ afterCharacterId: BASE + 100 });

    expect(stored).toEqual([BASE + 101]);
  });

  it("never requests an ID past the INT32 limit", async () => {
    const INT32_MAX = 2_147_483_647;
    storeUpTo(INT32_MAX - 1);
    allocate(INT32_MAX, 1);

    const result = await run();

    expect(stored).toEqual([INT32_MAX]);
    expect(getCharactersDetail).toHaveBeenCalledTimes(1);
    expect(result.reachedNewestCharacter).toBe(false);
  });

  it("refuses to guess a start when no character in the range is stored", async () => {
    database.clear();

    await expect(run()).rejects.toThrow("afterCharacterId");
    expect(getCharactersDetail).not.toHaveBeenCalled();
  });
});
