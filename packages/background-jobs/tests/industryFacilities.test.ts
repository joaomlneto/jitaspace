import {
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type { JobContext } from "../core";
import type { BackfillChangeLogPayload } from "../helpers/backfillChangeLog";
import type * as EveRef from "../helpers/everef";
import type { EveRefHistoryPart } from "../helpers/everef";
import type * as Track from "../jobs/scrape/esi/trackIndustryFacilities";
import type * as Backfill from "../jobs/scrape/everef/backfillIndustryFacilities";

// @swc/jest doesn't hoist jest.mock, so the state the factories close over is
// declared first and the jobs are imported lazily in beforeAll. ESI and EVE
// Ref are stubbed, and IndustryFacility is kept in memory. The replay itself
// (budget, tarballs, retries) is covered by marketPrices.test.ts.

interface Row {
  facilityId: number;
  validFrom: Date;
  ownerId: number | null;
  regionId: number | null;
  solarSystemId: number | null;
  typeId: number | null;
  tax: number | null;
  isDeleted: boolean;
}
let rows: Row[];
/** What the database holds, and in which order rows were created. */
let created: string[];
let typeIds: Set<number>;

const NO_VALUES = {
  ownerId: null,
  regionId: null,
  solarSystemId: null,
  typeId: null,
  tax: null,
};

interface Where {
  validFrom?: Date | { lt: Date };
  facilityId?: { in: number[] };
  isDeleted?: boolean;
  OR?: Where[];
}
const matches = (row: Row, where: Where): boolean =>
  (where.validFrom === undefined ||
    (where.validFrom instanceof Date
      ? +row.validFrom === +where.validFrom
      : row.validFrom < where.validFrom.lt)) &&
  (where.facilityId?.in.includes(row.facilityId) ?? true) &&
  (where.isDeleted === undefined || row.isDeleted === where.isDeleted) &&
  (where.OR?.some((or) => matches(row, or)) ?? true);

const db = {
  industryFacility: {
    groupBy: ({ where }: { where: Where }) => {
      const newest = new Map<number, Date>();
      for (const row of rows.filter((r) => matches(r, where))) {
        const seen = newest.get(row.facilityId);
        if (!seen || row.validFrom > seen) {
          newest.set(row.facilityId, row.validFrom);
        }
      }
      return Promise.resolve(
        [...newest].map(([facilityId, validFrom]) => ({
          facilityId,
          _max: { validFrom },
        })),
      );
    },
    findMany: ({ where }: { where: Where }) =>
      Promise.resolve(rows.filter((row) => matches(row, where))),
    aggregate: () =>
      Promise.resolve({
        _min: {
          validFrom: rows.length
            ? new Date(Math.min(...rows.map((r) => +r.validFrom)))
            : null,
        },
      }),
    createMany: ({ data }: { data: Partial<Row>[] }) => {
      const fresh = data
        .map((row) => ({ ...NO_VALUES, ...row }) as Row)
        .filter(
          (row) =>
            !rows.some(
              (r) =>
                r.facilityId === row.facilityId &&
                +r.validFrom === +row.validFrom,
            ),
        );
      rows.push(...fresh);
      created.push(`facilities ${fresh.map((r) => r.facilityId).join()}`);
      return Promise.resolve({ count: fresh.length });
    },
    deleteMany: ({ where }: { where: Where }) => {
      const kept = rows.filter((row) => !matches(row, where));
      const count = rows.length - kept.length;
      rows = kept;
      return Promise.resolve({ count });
    },
  },
  type: {
    createMany: ({ data }: { data: { typeId: number }[] }) => {
      const fresh = data.filter(({ typeId }) => !typeIds.has(typeId));
      for (const { typeId } of fresh) {
        typeIds.add(typeId);
        created.push(`type ${typeId}`);
      }
      return Promise.resolve({ count: fresh.length });
    },
  },
};
jest.mock("../db", () => ({ prisma: db }));

const ensured: { corporationIds?: number[]; stationIds?: number[] }[] = [];
jest.mock("../helpers/publicContractsDb.ts", () => ({
  ensureReferences: (ids: (typeof ensured)[number]) => {
    ensured.push(ids);
    created.push("references");
    return Promise.resolve(0);
  },
}));

let esi: { data: unknown; headers: Record<string, unknown> };
jest.mock("@jitaspace/esi-client", () => ({
  ...jest.requireActual<object>("@jitaspace/esi-client"),
  getIndustryFacilities: () => Promise.resolve(esi),
}));

let parts: EveRefHistoryPart[];
let files: Record<string, { name: string; etag: string; reading: unknown }[]>;
const archives: string[] = [];
jest.mock("../helpers/everef.ts", () => ({
  ...jest.requireActual<typeof EveRef>("../helpers/everef.ts"),
  listEveRefHistory: (archive: string) => {
    archives.push(archive);
    return Promise.resolve(parts);
  },
  fetchEveRefIndex: (url: string) =>
    Promise.resolve({
      files: (files[url] ?? []).map(({ name, etag }) => ({
        name,
        etag,
        url: `${url}/${name}`,
      })),
    }),
  fetchEveRef: (url: string) => {
    const at = url.lastIndexOf("/");
    const file = files[url.slice(0, at)]?.find(
      ({ name }) => name === url.slice(at + 1),
    );
    return Promise.resolve(Buffer.from(JSON.stringify(file?.reading)));
  },
}));

let track: typeof Track.trackIndustryFacilities;
let backfill: typeof Backfill.backfillEveRefIndustryFacilities;
beforeAll(async () => {
  ({ trackIndustryFacilities: track } =
    await import("../jobs/scrape/esi/trackIndustryFacilities"));
  ({ backfillEveRefIndustryFacilities: backfill } =
    await import("../jobs/scrape/everef/backfillIndustryFacilities"));
});

const logger = { info: jest.fn(), warn: jest.fn() };
const t = (iso: string) => new Date(`${iso}Z`);

const JITA = 60003760;
const AMARR = 60008494;
const DODIXIE = 60011866;
const ZARZAKH = 60015187;

const facility = (facilityId: number, ownerId: number, tax?: number) => ({
  facility_id: facilityId,
  owner_id: ownerId,
  region_id: 10000002,
  solar_system_id: 30000142,
  type_id: 52678,
  ...(tax === undefined ? {} : { tax }),
});
const row = (
  facilityId: number,
  validFrom: string,
  ownerId: number,
  tax: number | null = null,
): Row => ({
  facilityId,
  validFrom: t(validFrom),
  ownerId,
  regionId: 10000002,
  solarSystemId: 30000142,
  typeId: 52678,
  tax,
  isDeleted: false,
});
const deleted = (facilityId: number, validFrom: string): Row => ({
  facilityId,
  validFrom: t(validFrom),
  ...NO_VALUES,
  isDeleted: true,
});
const sorted = () =>
  [...rows].sort(
    (a, b) => a.facilityId - b.facilityId || +a.validFrom - +b.validFrom,
  );

beforeEach(() => {
  jest.clearAllMocks();
  rows = [];
  created = [];
  typeIds = new Set([52678]);
  ensured.length = 0;
  archives.length = 0;
  esi = { data: [], headers: {} };
});

describe("esi-track-industry-facilities", () => {
  const poll = (lastModified: string) => {
    esi.headers = {
      "last-modified": new Date(`${lastModified}Z`).toUTCString(),
    };
    return track.handler({ payload: {}, logger } as unknown as JobContext<
      Record<string, never>
    >);
  };

  it("stores each new or changed facility, marks those gone, and relists", async () => {
    rows = [
      row(JITA, "2026-12-01T10:00:00", 1),
      row(AMARR, "2026-12-01T10:00:00", 2),
      row(DODIXIE, "2026-12-01T10:00:00", 3),
      row(ZARZAKH, "2026-11-01T10:00:00", 4),
      deleted(ZARZAKH, "2026-12-01T10:00:00"),
    ];
    esi.data = [
      facility(JITA, 1), // unchanged
      facility(AMARR, 2, 0.1), // now has a tax
      facility(ZARZAKH, 4), // listed again
      { ...facility(60015252, 5), type_id: 99 }, // new, of an unknown type
    ];
    await expect(poll("2026-12-02T10:00:00")).resolves.toEqual({
      stats: {
        observedAt: "2026-12-02T10:00:00.000Z",
        facilities: 4,
        rows: 4,
        delisted: 1,
        placeholderTypes: 1,
      },
    });
    expect(
      sorted().filter((r) => +r.validFrom === +t("2026-12-02T10:00:00")),
    ).toEqual([
      row(AMARR, "2026-12-02T10:00:00", 2, 0.1),
      deleted(DODIXIE, "2026-12-02T10:00:00"),
      row(ZARZAKH, "2026-12-02T10:00:00", 4),
      { ...row(60015252, "2026-12-02T10:00:00", 5), typeId: 99 },
    ]);
  });

  it("creates what the changed facilities point at before storing them", async () => {
    rows = [
      row(JITA, "2026-12-01T10:00:00", 1),
      row(DODIXIE, "2026-12-01T10:00:00", 3),
    ];
    esi.data = [
      facility(JITA, 1),
      { ...facility(AMARR, 2), type_id: 99 },
      facility(ZARZAKH, 2),
    ];
    await poll("2026-12-02T10:00:00");
    // Neither the unchanged facility nor the one gone.
    expect(ensured).toEqual([
      { corporationIds: [2], stationIds: [AMARR, ZARZAKH] },
    ]);
    // The type first: a station created from the SDE points at it.
    expect(created).toEqual([
      "type 99",
      "references",
      `facilities ${[AMARR, ZARZAKH, DODIXIE].join()}`,
    ]);
  });

  it("stores nothing for a reading no newer than the newest stored", async () => {
    rows = [row(JITA, "2026-12-02T10:00:00", 1)];
    esi.data = [facility(JITA, 2)];
    await expect(poll("2026-12-02T10:00:00")).resolves.toMatchObject({
      stats: { rows: 0, newest: "2026-12-02T10:00:00.000Z" },
    });
    await poll("2026-12-02T09:00:00");
    expect(rows).toHaveLength(1);
  });

  it("writes nothing when a newer reading changes nothing", async () => {
    rows = [row(JITA, "2026-12-02T10:00:00", 1)];
    esi.data = [facility(JITA, 1)];
    await expect(poll("2026-12-02T11:00:00")).resolves.toMatchObject({
      stats: { rows: 0, delisted: 0 },
    });
    expect(created).toEqual([]);
  });

  it.each([
    ["owner_id", 7],
    ["region_id", 7],
    ["solar_system_id", 7],
    ["type_id", 7],
    ["tax", 0.05],
  ])("takes a different %s for a change", async (field, value) => {
    rows = [row(JITA, "2026-12-01T10:00:00", 1)];
    esi.data = [{ ...facility(JITA, 1), [field]: value }];
    await expect(poll("2026-12-02T10:00:00")).resolves.toMatchObject({
      stats: { rows: 1, delisted: 0 },
    });
  });

  it("fails on a response that lists no facility, or is not a list", async () => {
    rows = [row(JITA, "2026-12-01T10:00:00", 1)];
    esi.data = [];
    await expect(poll("2026-12-02T10:00:00")).rejects.toThrow(/no facilities/);
    esi.data = { error: "Timeout contacting tranquility" };
    await expect(poll("2026-12-02T10:00:00")).rejects.toThrow(/no facilities/);
    expect(rows).toHaveLength(1);
  });
});

describe("backfill-everef-industry-facilities", () => {
  const send = jest.fn((..._args: unknown[]) => Promise.resolve());
  const run = (payload: BackfillChangeLogPayload) =>
    backfill.handler({
      payload,
      logger,
      send,
    } as unknown as JobContext<BackfillChangeLogPayload>);
  /** Runs a whole chain from `payload`, as Trigger.dev would. */
  const chain = async (payload: BackfillChangeLogPayload) => {
    for (let next: unknown = payload; next !== undefined; ) {
      send.mockClear();
      await run(next as BackfillChangeLogPayload);
      const [jobId, following] = send.mock.calls[0] ?? [];
      if (jobId !== undefined) expect(jobId).toBe(backfill.id);
      next = following;
    }
  };

  const day = (key: string): EveRefHistoryPart => ({
    kind: "day",
    key,
    url: `https://everef/${key}`,
  });
  const file = (at: string, etag: string, reading: unknown) => ({
    name: `industry-facilities-${at.replace("T", "_").replaceAll(":", "-")}.json.bz2`,
    etag,
    reading,
  });

  beforeEach(() => {
    parts = [day("2026-12-01"), day("2026-12-02"), day("2026-12-03")];
    files = {
      "https://everef/2026-12-01": [
        file("2026-12-01T00:42:01", "a", [
          facility(JITA, 1),
          facility(AMARR, 2),
        ]),
        file("2026-12-01T01:42:01", "err", { error: "gateway timeout" }),
        file("2026-12-01T02:42:01", "b", [
          facility(JITA, 1),
          facility(AMARR, 3),
        ]),
      ],
      "https://everef/2026-12-02": [
        file("2026-12-02T00:42:01", "c", [facility(AMARR, 3)]),
      ],
      "https://everef/2026-12-03": [
        file("2026-12-03T00:42:01", "b", [
          facility(JITA, 1),
          facility(AMARR, 3),
        ]),
      ],
    };
  });
  const replayed = [
    row(JITA, "2026-12-01T00:42:01", 1),
    deleted(JITA, "2026-12-02T00:42:01"),
    row(JITA, "2026-12-03T00:42:01", 1),
    row(AMARR, "2026-12-01T00:42:01", 2),
    row(AMARR, "2026-12-01T02:42:01", 3),
  ];

  it("replays the whole archive on an empty table, part by part", async () => {
    await chain({ budgetMinutes: 0 });
    expect(sorted()).toEqual(replayed);
    expect(new Set(archives)).toEqual(new Set(["industry-facilities"]));
  });

  it("stores nothing twice when a run is retried", async () => {
    await chain({ before: null });
    await run({ before: null });
    await run({ before: null, after: "2026-12-01" });
    expect(sorted()).toEqual(replayed);
  });

  it("stops at the first poll and deletes the polled rows the replay repeats", async () => {
    rows = [
      row(JITA, "2026-12-02T12:00:00", 1), // listed again since the replay
      row(AMARR, "2026-12-02T12:00:00", 3), // repeats the replay
      row(DODIXIE, "2026-12-02T12:00:00", 5), // new since the replay
      row(AMARR, "2026-12-02T13:00:00", 4),
    ];
    await chain({});
    const stitched = [
      row(JITA, "2026-12-01T00:42:01", 1),
      deleted(JITA, "2026-12-02T00:42:01"),
      row(JITA, "2026-12-02T12:00:00", 1),
      row(AMARR, "2026-12-01T00:42:01", 2),
      row(AMARR, "2026-12-01T02:42:01", 3),
      row(AMARR, "2026-12-02T13:00:00", 4),
      row(DODIXIE, "2026-12-02T12:00:00", 5),
    ];
    expect(sorted()).toEqual(stitched);
    // Stitching again deletes nothing more.
    await run({ before: "2026-12-02T12:00:00.000Z", after: "2026-12-02" });
    expect(sorted()).toEqual(stitched);
  });
});
