import {
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type { JobContext } from "../core";
import type { SovereigntyCampaign } from "../db";
import type { BackfillChangeLogPayload } from "../helpers/backfillChangeLog";
import type * as EveRef from "../helpers/everef";
import type { EveRefHistoryPart } from "../helpers/everef";
import type * as Track from "../jobs/scrape/esi/trackSovereigntyCampaigns";
import type * as Backfill from "../jobs/scrape/everef/backfillSovereigntyCampaigns";
import { storedRows } from "./utils/storedRows";

// @swc/jest doesn't hoist jest.mock, so the state the factories close over is
// declared first and the jobs are imported lazily in beforeAll. ESI and EVE
// Ref are stubbed, and SovereigntyCampaign is kept in memory. The replay
// itself (budget, tarballs, retries) is covered by marketPrices.test.ts.

type Row = SovereigntyCampaign;
let rows: Row[];
/** In which order rows were created. */
let created: string[];

const NO_VALUES = {
  eventType: null,
  structureId: null,
  solarSystemId: null,
  constellationId: null,
  defenderId: null,
  startTime: null,
  attackersScore: null,
  defenderScore: null,
};

interface Where {
  campaignId?: number;
  validFrom?: Date | { lt?: Date; gte?: Date };
  OR?: Where[];
}
const matchesTime = (time: Date, where: Where["validFrom"]) => {
  if (where === undefined) return true;
  if (where instanceof Date) return +time === +where;
  return (
    (where.lt === undefined || time < where.lt) &&
    (where.gte === undefined || time >= where.gte)
  );
};
const matches = (row: Row, where: Where): boolean =>
  (where.campaignId === undefined || row.campaignId === where.campaignId) &&
  matchesTime(row.validFrom, where.validFrom) &&
  (where.OR?.some((or) => matches(row, or)) ?? true);

/** Solar systems, constellations and alliances with no row. */
const absent = new Set<number>();
/** The alliances ESI has, of those. */
const onEsi = new Set<number>();

const db = {
  alliance: storedRows(absent),
  constellation: storedRows(absent),
  solarSystem: storedRows(absent),
  sovereigntyCampaign: {
    groupBy: ({ where }: { where: Where }) => {
      const groups = new Map<string, Row>();
      for (const row of rows.filter((r) => matches(r, where))) {
        const key = `${row.campaignId} ${row.isDeleted}`;
        const seen = groups.get(key);
        if (!seen || row.validFrom > seen.validFrom) groups.set(key, row);
      }
      return Promise.resolve(
        [...groups.values()].map(({ campaignId, isDeleted, validFrom }) => ({
          campaignId,
          isDeleted,
          _max: { validFrom },
        })),
      );
    },
    findMany: ({
      where,
      omit = {},
    }: {
      where: Where;
      omit?: Partial<Record<keyof Row, boolean>>;
    }) =>
      Promise.resolve(
        rows
          .filter((row) => matches(row, where))
          .sort((a, b) => +a.validFrom - +b.validFrom)
          .map((row) =>
            Object.fromEntries(
              Object.entries(row).filter(([k]) => !omit[k as keyof Row]),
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
    createMany: ({ data }: { data: Partial<Row>[] }) => {
      const fresh = data
        .map((row) => ({ ...NO_VALUES, ...row }) as Row)
        .filter(
          (row) =>
            !rows.some(
              (r) =>
                r.campaignId === row.campaignId &&
                +r.validFrom === +row.validFrom,
            ),
        );
      rows.push(...fresh);
      created.push(`campaigns ${fresh.map((r) => r.campaignId).join()}`);
      return Promise.resolve({ count: fresh.length });
    },
    deleteMany: ({ where }: { where: Where }) => {
      const kept = rows.filter((row) => !matches(row, where));
      const count = rows.length - kept.length;
      rows = kept;
      return Promise.resolve({ count });
    },
  },
};
jest.mock("../db", () => ({ prisma: db }));

jest.mock("../helpers/createCorpAndItsRefs", () => ({
  createCorpAndItsRefRecords: ({
    missingAllianceIds,
  }: {
    missingAllianceIds: Set<number>;
  }) => {
    created.push(`alliances ${[...missingAllianceIds].join()}`);
    for (const id of missingAllianceIds) if (onEsi.has(id)) absent.delete(id);
    return Promise.resolve();
  },
}));
// The SDE has none of the ids asked for.
jest.mock("@jitaspace/sde-client", () => ({
  fetchSdeRecord: () =>
    Promise.reject(
      Object.assign(new Error("Not found"), {
        isAxiosError: true,
        response: { status: 404 },
      }),
    ),
}));

let esi: { data: unknown; headers: Record<string, unknown> };
jest.mock("@jitaspace/esi-client", () => ({
  ...jest.requireActual<object>("@jitaspace/esi-client"),
  getSovereigntyCampaigns: () => Promise.resolve(esi),
}));

let parts: EveRefHistoryPart[];
let files: Record<string, { name: string; etag: string; reading: unknown }[]>;
const archives: string[] = [];
/** Called before each archived reading is read, with its file's name. */
let beforeFile: (name: string) => Promise<void>;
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
  fetchEveRef: async (url: string) => {
    const at = url.lastIndexOf("/");
    const name = url.slice(at + 1);
    await beforeFile(name);
    const file = files[url.slice(0, at)]?.find((f) => f.name === name);
    return Buffer.from(JSON.stringify(file?.reading));
  },
}));

let track: typeof Track.trackSovereigntyCampaigns;
let backfill: typeof Backfill.backfillEveRefSovereigntyCampaigns;
beforeAll(async () => {
  ({ trackSovereigntyCampaigns: track } =
    await import("../jobs/scrape/esi/trackSovereigntyCampaigns"));
  ({ backfillEveRefSovereigntyCampaigns: backfill } =
    await import("../jobs/scrape/everef/backfillSovereigntyCampaigns"));
});

const logger = { info: jest.fn(), warn: jest.fn() };
const t = (iso: string) => new Date(`${iso}Z`);

const START = "2026-12-01T12:00:00";
/** As ESI lists it. */
const campaign = (campaignId: number, attackers = 0.4, defenderId = 7) => ({
  campaign_id: campaignId,
  event_type: "ihub_defense",
  structure_id: 1056710158699,
  solar_system_id: 30000688,
  constellation_id: 20000100,
  defender_id: defenderId,
  start_time: `${START}Z`,
  attackers_score: attackers,
  defender_score: 0.6,
});
/** The same, as stored. */
const row = (
  campaignId: number,
  validFrom: string,
  attackersScore = 0.4,
  defenderId = 7,
): Row => ({
  campaignId,
  validFrom: t(validFrom),
  eventType: "ihub_defense",
  structureId: 1056710158699n,
  solarSystemId: 30000688,
  constellationId: 20000100,
  defenderId,
  startTime: t(START),
  attackersScore,
  defenderScore: 0.6,
  isDeleted: false,
});
const over = (campaignId: number, validFrom: string): Row => ({
  campaignId,
  validFrom: t(validFrom),
  ...NO_VALUES,
  isDeleted: true,
});
const sorted = () =>
  [...rows].sort(
    (a, b) => a.campaignId - b.campaignId || +a.validFrom - +b.validFrom,
  );

const poll = (lastModified: string) => {
  esi.headers = { "last-modified": t(lastModified).toUTCString() };
  return track.handler({ payload: {}, logger } as unknown as JobContext<
    Record<string, never>
  >);
};

beforeEach(() => {
  jest.clearAllMocks();
  rows = [];
  created = [];
  absent.clear();
  onEsi.clear();
  archives.length = 0;
  esi = { data: [], headers: {} };
  beforeFile = () => Promise.resolve();
});

describe("esi-track-sovereignty-campaigns", () => {
  it("stores each new or changed campaign, and marks those over", async () => {
    rows = [
      row(1, "2026-12-01T10:00:00"),
      row(2, "2026-12-01T10:00:00"),
      row(3, "2026-12-01T09:00:00"),
      row(3, "2026-12-01T10:00:00", 0.5),
      row(4, "2026-12-01T09:00:00"),
      over(4, "2026-12-01T10:00:00"),
    ];
    const before = sorted();
    esi.data = [
      campaign(1), // unchanged
      campaign(2, 0.47), // the attackers scored
      campaign(5), // new
    ];
    await expect(poll("2026-12-01T11:00:00")).resolves.toEqual({
      stats: {
        observedAt: "2026-12-01T11:00:00.000Z",
        campaigns: 3,
        rows: 3,
        ended: 1,
      },
    });
    expect(sorted().filter((r) => !before.includes(r))).toEqual([
      row(2, "2026-12-01T11:00:00", 0.47),
      over(3, "2026-12-01T11:00:00"),
      row(5, "2026-12-01T11:00:00"),
    ]);
  });

  it("stores a freeport event without a defender or scores", async () => {
    const {
      attackers_score: _attackers,
      defender_score: _defenders,
      defender_id: _defender,
      ...event
    } = campaign(1);
    esi.data = [
      {
        ...event,
        event_type: "station_freeport",
        participants: [{ alliance_id: 7, score: 0.2 }],
      },
    ];
    await poll("2026-12-01T11:00:00");
    expect(rows).toEqual([
      {
        ...row(1, "2026-12-01T11:00:00"),
        eventType: "station_freeport",
        defenderId: null,
        attackersScore: null,
        defenderScore: null,
      },
    ]);
    expect(created).toEqual(["campaigns 1"]);
  });

  it("creates the defenders of new campaigns before storing them", async () => {
    absent.add(8);
    onEsi.add(8);
    rows = [row(1, "2026-12-01T10:00:00", 0.4, 7)];
    esi.data = [campaign(1, 0.5, 7), campaign(2, 0.4, 8)];
    await poll("2026-12-01T11:00:00");
    expect(created).toEqual(["alliances 8", "campaigns 1,2"]);
    expect(rows).toContainEqual(row(2, "2026-12-01T11:00:00", 0.4, 8));
  });

  it("stores null for an id that exists nowhere, once", async () => {
    const warn = jest
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    for (const id of [5, 6, 8]) absent.add(id);
    esi.data = [
      { ...campaign(1), solar_system_id: 5, constellation_id: 6 },
      campaign(2, 0.4, 8),
      campaign(3),
    ];
    await poll("2026-12-01T11:00:00");
    const stored = [
      {
        ...row(1, "2026-12-01T11:00:00"),
        solarSystemId: null,
        constellationId: null,
      },
      { ...row(2, "2026-12-01T11:00:00"), defenderId: null },
      row(3, "2026-12-01T11:00:00"),
    ];
    expect(sorted()).toEqual(stored);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("exist nowhere"),
      new Map([
        ["SolarSystem", new Set([5])],
        ["Constellation", new Set([6])],
        ["Alliance", new Set([8])],
      ]),
    );

    // Still listed: neither changed nor over.
    await expect(poll("2026-12-01T12:00:00")).resolves.toMatchObject({
      stats: { rows: 0, ended: 0 },
    });
    expect(sorted()).toEqual(stored);

    // The SDE and ESI have them after all.
    absent.clear();
    await expect(poll("2026-12-01T13:00:00")).resolves.toMatchObject({
      stats: { rows: 2, ended: 0 },
    });
    expect(rows).toContainEqual(row(2, "2026-12-01T13:00:00", 0.4, 8));
    warn.mockRestore();
  });

  it("takes an empty list for every campaign being over", async () => {
    rows = [row(1, "2026-12-01T10:00:00"), row(2, "2026-12-01T10:00:00")];
    esi.data = [];
    await expect(poll("2026-12-01T11:00:00")).resolves.toMatchObject({
      stats: { campaigns: 0, rows: 2, ended: 2 },
    });
    // The next one adds nothing, and a new campaign is stored as usual.
    await expect(poll("2026-12-01T12:00:00")).resolves.toMatchObject({
      stats: { campaigns: 0, rows: 0, ended: 0 },
    });
    esi.data = [campaign(3)];
    await poll("2026-12-01T13:00:00");
    expect(sorted()).toEqual([
      row(1, "2026-12-01T10:00:00"),
      over(1, "2026-12-01T11:00:00"),
      row(2, "2026-12-01T10:00:00"),
      over(2, "2026-12-01T11:00:00"),
      row(3, "2026-12-01T13:00:00"),
    ]);
  });

  it("fails on a response that is not a list of campaigns", async () => {
    rows = [row(1, "2026-12-01T10:00:00")];
    for (const data of [{ error: "Timeout" }, "", [{ campaign_id: 1 }]]) {
      esi.data = data;
      await expect(poll("2026-12-01T11:00:00")).rejects.toThrow(/not a list/);
    }
    expect(rows).toHaveLength(1);
  });

  it("stores nothing for a reading no newer than the newest stored", async () => {
    rows = [
      row(1, "2026-12-01T09:00:00"),
      row(2, "2026-12-01T09:00:00"),
      over(2, "2026-12-01T10:00:00"), // the newest row is of one that is over
    ];
    esi.data = [campaign(1, 0.9)];
    await expect(poll("2026-12-01T10:00:00")).resolves.toMatchObject({
      stats: { rows: 0, newest: "2026-12-01T10:00:00.000Z" },
    });
    expect(rows).toHaveLength(3);
  });

  it.each([
    ["event_type", "tcu_defense"],
    ["structure_id", 5],
    ["solar_system_id", 5],
    ["constellation_id", 5],
    ["defender_id", 5],
    ["start_time", "2026-12-01T13:00:00Z"],
    ["attackers_score", 0.5],
    ["defender_score", 0.5],
  ])("takes a different %s for a change", async (field, value) => {
    rows = [row(1, "2026-12-01T10:00:00")];
    esi.data = [{ ...campaign(1), [field]: value }];
    await expect(poll("2026-12-01T11:00:00")).resolves.toMatchObject({
      stats: { rows: 1, ended: 0 },
    });
  });
});

describe("backfill-everef-sovereignty-campaigns", () => {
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
    name: `sovereignty-campaigns-${at.replace("T", "_").replaceAll(":", "-")}.json.bz2`,
    etag,
    reading,
  });

  beforeEach(() => {
    parts = [day("2026-12-01"), day("2026-12-02"), day("2026-12-03")];
    files = {
      "https://everef/2026-12-01": [
        file("2026-12-01T00:42:01", "a", [campaign(1), campaign(2)]),
        file("2026-12-01T01:42:01", "err", { error: "gateway timeout" }),
        file("2026-12-01T02:42:01", "b", [campaign(1, 0.5)]),
      ],
      // A quiet spell.
      "https://everef/2026-12-02": [file("2026-12-02T00:42:01", "c", [])],
      "https://everef/2026-12-03": [
        file("2026-12-03T00:42:01", "d", [campaign(3), campaign(4)]),
      ],
    };
  });
  const replayed = [
    row(1, "2026-12-01T00:42:01"),
    row(1, "2026-12-01T02:42:01", 0.5),
    over(1, "2026-12-02T00:42:01"),
    row(2, "2026-12-01T00:42:01"),
    over(2, "2026-12-01T02:42:01"),
    row(3, "2026-12-03T00:42:01"),
    row(4, "2026-12-03T00:42:01"),
  ];

  it("replays the whole archive on an empty table, part by part", async () => {
    await chain({ budgetMinutes: 0 });
    expect(sorted()).toEqual(replayed);
    expect(new Set(archives)).toEqual(new Set(["sovereignty-campaigns"]));
  });

  it("stores nothing twice when a run is retried", async () => {
    await chain({ before: null });
    await run({ before: null });
    await run({ before: null, after: "2026-12-01" });
    expect(sorted()).toEqual(replayed);
  });

  it("joins the first poll, and deletes what it repeats", async () => {
    rows = [
      row(3, "2026-12-03T00:50:00"), // repeats the replay
      row(4, "2026-12-03T00:50:00", 0.5), // changed since the replay
      row(5, "2026-12-03T00:50:00"), // new since the replay
      over(3, "2026-12-03T01:50:00"),
    ];
    await chain({});
    const joined = [
      ...replayed,
      over(3, "2026-12-03T01:50:00"),
      row(4, "2026-12-03T00:50:00", 0.5),
      row(5, "2026-12-03T00:50:00"),
    ].sort(
      (a, b) => a.campaignId - b.campaignId || +a.validFrom - +b.validFrom,
    );
    expect(sorted()).toEqual(joined);
    // Joining again deletes nothing more.
    await run({ before: "2026-12-03T00:50:00.000Z", after: "2026-12-03" });
    expect(sorted()).toEqual(joined);
  });

  it("leaves no trace of a poll that ran during the replay", async () => {
    rows = [row(3, "2026-12-03T00:50:00"), row(4, "2026-12-03T00:50:00")];
    esi.data = [campaign(3), campaign(4)];
    beforeFile = async (name) => {
      // Campaign 1 is the only one running at this point of the archive.
      if (!name.includes("2026-12-02")) return;
      await poll("2026-12-03T01:50:00");
      expect(rows).toContainEqual(over(1, "2026-12-03T01:50:00"));
    };
    await chain({});
    expect(sorted()).toEqual(replayed);
  });
});
