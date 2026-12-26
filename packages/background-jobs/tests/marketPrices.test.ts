import {
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type { JobContext } from "../core";
import type * as EveRef from "../helpers/everef";
import type { EveRefHistoryPart } from "../helpers/everef";
import type * as Track from "../jobs/scrape/esi/trackMarketPrices";
import type * as Backfill from "../jobs/scrape/everef/backfillMarketPrices";
import type { BackfillEveRefMarketPricesPayload } from "../jobs/scrape/everef/backfillMarketPrices";

// @swc/jest doesn't hoist jest.mock, so the state the factories close over is
// declared first and the jobs are imported lazily in beforeAll. ESI and EVE
// Ref are stubbed, and MarketPrice is kept in memory, raw SQL included.

interface Row {
  typeId: number;
  validFrom: Date;
  adjustedPrice: number | null;
  averagePrice: number | null;
  isDeleted: boolean;
}
let rows: Row[];
let typeIds: Set<number>;
/** Types the SDE has, but the database may not. */
let sdeTypeIds: Set<number>;
let placeholders: number[];

const insert = (fresh: Row[]) => {
  const orphan = fresh.find((row) => !typeIds.has(row.typeId));
  if (orphan) throw new Error(`No type ${orphan.typeId}`);
  const added = fresh.filter(
    (row) =>
      !rows.some(
        (r) => r.typeId === row.typeId && +r.validFrom === +row.validFrom,
      ),
  );
  rows.push(...added);
  return added.length;
};
const lastBefore = (typeId: number, before: Date) =>
  rows
    .filter((r) => r.typeId === typeId && r.validFrom < before)
    .sort((a, b) => +b.validFrom - +a.validFrom)[0];

const db = {
  marketPrice: {
    groupBy: ({ where }: { where: { validFrom?: { lt: Date } } }) => {
      const newest = new Map<number, Date>();
      for (const row of rows) {
        if (where.validFrom && row.validFrom >= where.validFrom.lt) continue;
        const seen = newest.get(row.typeId);
        if (!seen || row.validFrom > seen)
          newest.set(row.typeId, row.validFrom);
      }
      return Promise.resolve(
        [...newest].map(([typeId, validFrom]) => ({
          typeId,
          _max: { validFrom },
        })),
      );
    },
    findMany: ({
      where,
    }: {
      where: { OR: { validFrom: Date; typeId: { in: number[] } }[] };
    }) =>
      Promise.resolve(
        rows.filter((row) =>
          where.OR.some(
            (or) =>
              +or.validFrom === +row.validFrom &&
              or.typeId.in.includes(row.typeId),
          ),
        ),
      ),
    aggregate: () =>
      Promise.resolve({
        _min: {
          validFrom: rows.length
            ? new Date(Math.min(...rows.map((r) => +r.validFrom)))
            : null,
        },
      }),
    createMany: ({ data }: { data: Row[] }) =>
      Promise.resolve({ count: insert(data) }),
  },
  $executeRaw: (strings: TemplateStringsArray, ...values: unknown[]) => {
    const sql = strings.join("?");
    if (sql.includes("INSERT")) {
      const [validFrom, ids, adjusted, average, deleted] = values as [
        Date,
        number[],
        (number | null)[],
        (number | null)[],
        boolean[],
      ];
      return Promise.resolve(
        insert(
          ids.map((typeId, i) => ({
            typeId,
            validFrom,
            adjustedPrice: adjusted[i] ?? null,
            averagePrice: average[i] ?? null,
            isDeleted: deleted[i] ?? false,
          })),
        ),
      );
    }
    const boundary = values[0] as Date;
    const redundant = rows.filter((row) => {
      if (+row.validFrom !== +boundary) return false;
      const before = lastBefore(row.typeId, boundary);
      return (
        before?.isDeleted === row.isDeleted &&
        before.adjustedPrice === row.adjustedPrice &&
        before.averagePrice === row.averagePrice
      );
    });
    rows = rows.filter((row) => !redundant.includes(row));
    return Promise.resolve(redundant.length);
  },
};
jest.mock("../db", () => ({ prisma: db }));
jest.mock("../helpers/staticReferences.ts", () => ({
  ensureStaticRows: (_table: string, ids: number[]) => {
    const missing = ids.filter((typeId) => !typeIds.has(typeId));
    for (const typeId of missing) {
      if (sdeTypeIds.has(typeId)) typeIds.add(typeId);
    }
    return Promise.resolve(
      new Set(missing.filter((typeId) => !typeIds.has(typeId))),
    );
  },
  createPlaceholderTypes: (ids: Set<number>) => {
    for (const typeId of ids) typeIds.add(typeId);
    placeholders.push(...ids);
    return Promise.resolve();
  },
}));

let esi: { data: unknown; headers: Record<string, unknown> };
jest.mock("@jitaspace/esi-client", () => ({
  ...jest.requireActual<object>("@jitaspace/esi-client"),
  getMarketsPrices: () => Promise.resolve(esi),
}));

// EVE Ref: each file's body is the reading itself. A yearly tarball is the
// list of its entries, read `tarReads` times: a download that drops and
// starts over is read again.
let parts: EveRefHistoryPart[];
let files: Record<string, { name: string; etag: string; reading: unknown }[]>;
let tar: { name: string; reading: unknown }[];
let tarReads: number;
const downloaded: string[] = [];
jest.mock("../helpers/everef.ts", () => ({
  ...jest.requireActual<typeof EveRef>("../helpers/everef.ts"),
  eachTarXzFile: async (
    _response: Response,
    select: (name: string) => ((content: Buffer) => Promise<void>) | null,
  ) => {
    for (const entry of tar) {
      const handle = select(entry.name);
      if (handle) await handle(Buffer.from(JSON.stringify(entry.reading)));
    }
  },
  listEveRefHistory: () => Promise.resolve(parts),
  fetchEveRefIndex: (url: string) =>
    Promise.resolve({
      files: (files[url] ?? []).map(({ name, etag }) => ({
        name,
        etag,
        url: `${url}/${name}`,
      })),
    }),
  fetchEveRef: async (
    url: string,
    _policy: unknown,
    read: (response: Response) => Promise<unknown>,
  ) => {
    downloaded.push(url);
    if (url.endsWith(".tar.xz")) {
      for (let i = 1; i < tarReads; i++) await read(new Response(""));
      return read(new Response(""));
    }
    const [dir, name] = [
      url.slice(0, url.lastIndexOf("/")),
      url.slice(url.lastIndexOf("/") + 1),
    ];
    const file = (files[dir] ?? []).find((f) => f.name === name);
    return Buffer.from(JSON.stringify(file?.reading));
  },
}));

let track: typeof Track.trackMarketPrices;
let backfill: typeof Backfill.backfillEveRefMarketPrices;
beforeAll(async () => {
  ({ trackMarketPrices: track } =
    await import("../jobs/scrape/esi/trackMarketPrices"));
  ({ backfillEveRefMarketPrices: backfill } =
    await import("../jobs/scrape/everef/backfillMarketPrices"));
});

const logger = { info: jest.fn(), warn: jest.fn() };
const t = (iso: string) => new Date(`${iso}Z`);
const price = (typeId: number, adjusted?: number, average?: number) => ({
  type_id: typeId,
  ...(adjusted === undefined ? {} : { adjusted_price: adjusted }),
  ...(average === undefined ? {} : { average_price: average }),
});
const row = (
  typeId: number,
  validFrom: string,
  adjustedPrice: number | null,
  averagePrice: number | null,
  isDeleted = false,
): Row => ({
  typeId,
  validFrom: t(validFrom),
  adjustedPrice,
  averagePrice,
  isDeleted,
});
const sorted = () =>
  [...rows].sort((a, b) => a.typeId - b.typeId || +a.validFrom - +b.validFrom);

const poll = (lastModified: string) => {
  esi.headers = { "last-modified": new Date(`${lastModified}Z`).toUTCString() };
  return track.handler({ payload: {}, logger } as unknown as JobContext<
    Record<string, never>
  >);
};

beforeEach(() => {
  jest.clearAllMocks();
  rows = [];
  typeIds = new Set([34, 35, 36, 37]);
  sdeTypeIds = new Set();
  placeholders = [];
  downloaded.length = 0;
  esi = { data: [], headers: {} };
});

describe("esi-track-market-prices", () => {
  it("stores each new or changed type, marks delisted ones, and relists", async () => {
    rows = [
      row(34, "2026-12-01T10:00:00", 5, 5.5),
      row(35, "2026-12-01T10:00:00", 7, 7.5),
      row(36, "2026-12-01T10:00:00", 9, 9.5),
      row(37, "2026-12-01T10:00:00", null, null, true),
    ];
    sdeTypeIds.add(98);
    esi.data = [
      price(34, 5, 5.5), // unchanged
      price(35, 8), // changed: average left out
      price(37, 1, 2), // listed again
      price(98), // new, and only the SDE has it
      price(99), // new, and unknown to the SDE too
    ];
    await expect(poll("2026-12-02T10:00:00")).resolves.toEqual({
      stats: {
        observedAt: "2026-12-02T10:00:00.000Z",
        types: 5,
        stored: 5,
        delisted: 1,
        placeholderTypes: 1,
      },
    });
    expect(placeholders).toEqual([99]);
    expect(
      sorted().filter((r) => +r.validFrom === +t("2026-12-02T10:00:00")),
    ).toEqual([
      row(35, "2026-12-02T10:00:00", 8, null),
      row(36, "2026-12-02T10:00:00", null, null, true),
      row(37, "2026-12-02T10:00:00", 1, 2),
      row(98, "2026-12-02T10:00:00", null, null),
      row(99, "2026-12-02T10:00:00", null, null),
    ]);
  });

  it("stores nothing for a reading no newer than the newest stored", async () => {
    rows = [row(34, "2026-12-02T10:00:00", 5, 5.5)];
    esi.data = [price(34, 6, 6)];
    await expect(poll("2026-12-02T10:00:00")).resolves.toMatchObject({
      stats: { stored: 0 },
    });
    await poll("2026-12-02T09:00:00");
    expect(rows).toHaveLength(1);
  });

  it("stores nothing when a newer reading changes nothing", async () => {
    rows = [row(34, "2026-12-02T10:00:00", 5, 5.5)];
    esi.data = [price(34, 5, 5.5)];
    await expect(poll("2026-12-02T11:00:00")).resolves.toMatchObject({
      stats: { stored: 0, delisted: 0 },
    });
  });

  it("fails on a response that lists no types, or is not a list", async () => {
    rows = [row(34, "2026-12-01T10:00:00", 5, 5.5)];
    esi.data = [];
    await expect(poll("2026-12-02T10:00:00")).rejects.toThrow(
      /no market prices/,
    );
    esi.data = { error: "Timeout contacting tranquility" };
    await expect(poll("2026-12-02T10:00:00")).rejects.toThrow(
      /no market prices/,
    );
    expect(rows).toHaveLength(1);
  });
});

describe("backfill-everef-market-prices", () => {
  const send = jest.fn((..._args: unknown[]) => Promise.resolve());
  const run = (payload: BackfillEveRefMarketPricesPayload) =>
    backfill.handler({
      payload,
      logger,
      send,
    } as unknown as JobContext<BackfillEveRefMarketPricesPayload>);
  /** Runs a whole chain from `payload`, as Trigger.dev would. */
  const chain = async (payload: BackfillEveRefMarketPricesPayload) => {
    const payloads = [payload];
    for (let next: unknown = payload; next !== undefined; ) {
      send.mockClear();
      await run(next as BackfillEveRefMarketPricesPayload);
      next = send.mock.calls[0]?.[1];
      if (next !== undefined) payloads.push(next as never);
    }
    return payloads;
  };

  const day = (key: string): EveRefHistoryPart => ({
    kind: "day",
    key,
    url: `https://everef/${key}`,
  });
  const file = (at: string, etag: string, reading: unknown) => ({
    name: `markets-prices-${at.replace("T", "_").replaceAll(":", "-")}.json.bz2`,
    etag,
    reading,
  });
  const entry = (at: string, reading: unknown) => ({
    name: `markets-prices/history/2025/${at.slice(0, 10)}/markets-prices-${at.replace("T", "_").replaceAll(":", "-")}.json`,
    reading,
  });
  const A = [price(34, 1, 1), price(35, 2, 2)];
  const B = [price(34, 1, 1), price(35, 3, 3), price(36, 4, 4)];
  const C = [price(35, 3, 3), price(36, 4, 4)];

  beforeEach(() => {
    tar = [];
    tarReads = 1;
    parts = [day("2026-12-01"), day("2026-12-02"), day("2026-12-03")];
    files = {
      "https://everef/2026-12-01": [
        file("2026-12-01T00:27:01", "a", A),
        file("2026-12-01T01:27:01", "a", A),
        file("2026-12-01T02:27:01", "err", { error: "gateway timeout" }),
        file("2026-12-01T03:27:01", "b", B),
      ],
      "https://everef/2026-12-02": [file("2026-12-02T00:27:01", "c", C)],
      "https://everef/2026-12-03": [file("2026-12-03T00:27:01", "b", B)],
    };
  });

  const replayed = [
    row(34, "2026-12-01T00:27:01", 1, 1),
    row(34, "2026-12-02T00:27:01", null, null, true),
    row(34, "2026-12-03T00:27:01", 1, 1),
    row(35, "2026-12-01T00:27:01", 2, 2),
    row(35, "2026-12-01T03:27:01", 3, 3),
    row(36, "2026-12-01T03:27:01", 4, 4),
  ];

  it("fixes the boundary first, then replays everything on an empty table", async () => {
    const payloads = await chain({ budgetMinutes: 0 });
    expect(payloads).toEqual([
      { budgetMinutes: 0 },
      { budgetMinutes: 0, before: null },
      { budgetMinutes: 0, before: null, after: "2026-12-01" },
      { budgetMinutes: 0, before: null, after: "2026-12-02" },
    ]);
    expect(sorted()).toEqual(replayed);
    // A repeated etag is not downloaded.
    expect(downloaded).not.toContain(
      "https://everef/2026-12-01/markets-prices-2026-12-01_01-27-01.json.bz2",
    );
    expect(placeholders).toEqual([]);
  });

  it("carries on after the part it is given, from the rows stored before it", async () => {
    rows = replayed.filter((r) => r.validFrom < t("2026-12-02T00:00:00"));
    await chain({ before: null, after: "2026-12-01" });
    expect(sorted()).toEqual(replayed);
    expect(downloaded.some((url) => url.includes("2026-12-01"))).toBe(false);
  });

  it("stores nothing twice, and nothing wrong, when a run is retried", async () => {
    await chain({ before: null });
    const once = sorted();
    // The retried run sees rows it stored itself, after the readings it
    // replays again.
    await run({ before: null, budgetMinutes: 60 });
    await run({ before: null, after: "2026-12-01", budgetMinutes: 60 });
    expect(sorted()).toEqual(once);
  });

  it("stops at the first poll and deletes the polled rows the replay repeats", async () => {
    // The first poll, at 2026-12-02T12:00, and one after.
    rows = [
      row(34, "2026-12-02T12:00:00", 9, 9), // changed since the replay
      row(35, "2026-12-02T12:00:00", 3, 3), // repeats the replay
      row(36, "2026-12-02T12:00:00", 4, 4), // repeats the replay
      row(35, "2026-12-02T13:00:00", 5, 5),
    ];
    const payloads = await chain({});
    expect(payloads[1]).toEqual({ before: "2026-12-02T12:00:00.000Z" });
    expect(sorted()).toEqual([
      row(34, "2026-12-01T00:27:01", 1, 1),
      row(34, "2026-12-02T00:27:01", null, null, true),
      row(34, "2026-12-02T12:00:00", 9, 9),
      row(35, "2026-12-01T00:27:01", 2, 2),
      row(35, "2026-12-01T03:27:01", 3, 3),
      row(35, "2026-12-02T13:00:00", 5, 5),
      row(36, "2026-12-01T03:27:01", 4, 4),
    ]);
    expect(downloaded.some((url) => url.includes("2026-12-03"))).toBe(false);
    // Stitching again deletes nothing more.
    const stitched = sorted();
    await run({ before: "2026-12-02T12:00:00.000Z", after: "2026-12-02" });
    expect(sorted()).toEqual(stitched);
  });

  it("creates a placeholder for a type neither the database nor the SDE holds", async () => {
    typeIds.delete(36);
    await chain({ before: null });
    expect(placeholders).toEqual([36]);
    expect(logger.warn).toHaveBeenCalled();
  });

  describe("a yearly tarball", () => {
    beforeEach(() => {
      parts = [
        { kind: "year", key: "2025", url: "https://everef/2025.tar.xz" },
        day("2026-12-02"),
      ];
      tar = [
        { name: "markets-prices/history/2025/index.json", reading: {} },
        entry("2025-12-30T00:27:01", A),
        entry("2025-12-30T01:27:01", A),
        entry("2025-12-31T00:27:01", B),
      ];
    });
    const expected = [
      row(34, "2025-12-30T00:27:01", 1, 1),
      row(34, "2026-12-02T00:27:01", null, null, true),
      row(35, "2025-12-30T00:27:01", 2, 2),
      row(35, "2025-12-31T00:27:01", 3, 3),
      row(36, "2025-12-31T00:27:01", 4, 4),
    ];

    it("is replayed entry by entry, before the days", async () => {
      await chain({ before: null });
      expect(sorted()).toEqual(expected);
    });

    it("skips what a dropped download already took when it starts over", async () => {
      tarReads = 2;
      await expect(chain({ before: null })).resolves.toBeDefined();
      expect(sorted()).toEqual(expected);
    });

    it("stops at the boundary part-way through", async () => {
      rows = [row(35, "2025-12-31T00:00:00", 3, 3)];
      await chain({});
      expect(sorted()).toEqual([
        row(34, "2025-12-30T00:27:01", 1, 1),
        row(35, "2025-12-30T00:27:01", 2, 2),
        row(35, "2025-12-31T00:00:00", 3, 3),
      ]);
    });

    it("fails on an entry older than the one before", async () => {
      tar.reverse();
      await expect(run({ before: null })).rejects.toThrow(/out of order/);
    });
  });
});
