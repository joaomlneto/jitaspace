import {
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type { SovereigntySystemsSolarsystem } from "@jitaspace/esi-client";

import type { JobLogger } from "../core";
import type { SovereigntyRow } from "../helpers/planSovereigntyUpdates";
import type { syncSovereignty as SyncSovereignty } from "../jobs/scrape/esi/syncSovereignty";
import { toSovereigntyRow } from "../helpers/planSovereigntyUpdates";
import { storedRows } from "./utils/storedRows";

// @swc/jest doesn't hoist jest.mock, so the mock fns are declared first and the
// factories close over them; the module is imported lazily in beforeAll.
// Prisma is stubbed; planSovereigntyUpdates runs for real.
let esiSystems: SovereigntySystemsSolarsystem[];

type Rows = Record<string, unknown>[];
const sovFindMany = jest.fn<(a?: unknown) => Promise<SovereigntyRow[]>>();
const sovCreateMany = jest.fn((_a: unknown) => Promise.resolve({ count: 0 }));
const sovUpdate = jest.fn((_a: unknown) => Promise.resolve({}));
const sovDeleteMany = jest.fn((_a: unknown) => Promise.resolve({ count: 0 }));
const solarSystemFindMany = jest.fn<(a?: unknown) => Promise<Rows>>();
const factionFindMany = jest.fn<(a?: unknown) => Promise<Rows>>();
const allianceFindMany = jest.fn<(a?: unknown) => Promise<Rows>>();
let knownAllianceIds: number[];

jest.mock("@jitaspace/sde-client", () => ({
  fetchSdeRecord: () =>
    Promise.reject(
      Object.assign(new Error("Not found"), {
        isAxiosError: true,
        response: { status: 404 },
      }),
    ),
}));
const absentCorporations = new Set<number>();
const createCorpAndItsRefRecords = jest.fn((_missing: unknown) =>
  Promise.resolve(),
);
jest.mock("../helpers/createCorpAndItsRefs", () => ({
  createCorpAndItsRefRecords: (missing: unknown) =>
    createCorpAndItsRefRecords(missing),
}));
jest.mock("../db", () => ({
  prisma: {
    solarSystemSovereignty: {
      findMany: (a?: unknown) => sovFindMany(a),
      createMany: (a: unknown) => sovCreateMany(a),
      update: (a: unknown) => sovUpdate(a),
      deleteMany: (a: unknown) => sovDeleteMany(a),
    },
    solarSystem: { findMany: (a?: unknown) => solarSystemFindMany(a) },
    faction: { findMany: (a?: unknown) => factionFindMany(a) },
    alliance: { findMany: (a?: unknown) => allianceFindMany(a) },
    corporation: storedRows(absentCorporations),
  },
}));

let syncSovereignty: typeof SyncSovereignty;

beforeAll(async () => {
  ({ syncSovereignty } = await import("../jobs/scrape/esi/syncSovereignty"));
});

const logger = {
  debug: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
} satisfies JobLogger;

const held = (
  solarSystemId: number,
  allianceId: number,
  corporationId = 98000001,
): SovereigntySystemsSolarsystem => ({
  solar_system_id: solarSystemId,
  claim: {
    alliance: {
      alliance_id: allianceId,
      corporation_id: corporationId,
      claimed_since: "2020-01-01T00:00:00Z",
      is_capital_system: false,
      sovereignty_hub: { id: 1030000000000 + solarSystemId },
      development: {
        activity_defense_multiplier: 1,
        military_level: 0,
        industrial_level: 0,
        strategic_level: 0,
      },
    },
  },
});

beforeEach(() => {
  jest.clearAllMocks();
  esiSystems = [];
  absentCorporations.clear();
  sovFindMany.mockResolvedValue([]);
  factionFindMany.mockResolvedValue([{ factionId: 500007 }]);
  knownAllianceIds = [];
  // The Alliance table holds `knownAllianceIds`; the job asks for the claimants.
  allianceFindMany.mockImplementation((a) =>
    Promise.resolve(
      (a as { where: { allianceId: { in: number[] } } }).where.allianceId.in
        .filter((allianceId) => knownAllianceIds.includes(allianceId))
        .map((allianceId) => ({ allianceId })),
    ),
  );
  solarSystemFindMany.mockImplementation((a) =>
    Promise.resolve(
      (
        a as { where: { solarSystemId: { in: number[] } } }
      ).where.solarSystemId.in.map((solarSystemId) => ({ solarSystemId })),
    ),
  );
});

describe("syncSovereignty", () => {
  it("creates, updates and deletes only what changed, and reports holders", async () => {
    esiSystems = [
      held(1, 10), // new
      held(2, 20), // taken from 10
      held(3, 30), // unchanged
      { solar_system_id: 4, claim: { faction: { faction_id: 500007 } } },
    ];
    sovFindMany.mockResolvedValue([
      toSovereigntyRow(held(2, 10)),
      toSovereigntyRow(held(3, 30)),
      toSovereigntyRow({
        solar_system_id: 4,
        claim: { faction: { faction_id: 500007 } },
      }),
      toSovereigntyRow(held(5, 50)), // no longer listed
    ]);

    knownAllianceIds = [10, 20, 30];
    const result = await syncSovereignty({
      solarSystems: esiSystems,
      logger,
    });

    expect(sovCreateMany).toHaveBeenCalledWith({
      data: [toSovereigntyRow(held(1, 10))],
    });
    expect(sovUpdate).toHaveBeenCalledTimes(1);
    expect(sovUpdate).toHaveBeenCalledWith({
      where: { solarSystemId: 2 },
      data: expect.objectContaining({ allianceId: 20 }),
    });
    expect(sovDeleteMany).toHaveBeenCalledWith({
      where: { solarSystemId: { in: [5] } },
    });
    expect(result.affectedAllianceIds.sort((a, b) => a - b)).toEqual([
      10, 20, 50,
    ]);
    expect(result.stats).toEqual({
      systems: 4,
      allianceHeld: 3,
      added: 1,
      updated: 1,
      removed: 1,
      skipped: 0,
    });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("writes nothing when nothing changed", async () => {
    esiSystems = [held(1, 10)];
    sovFindMany.mockResolvedValue([toSovereigntyRow(held(1, 10))]);

    knownAllianceIds = [10];
    const result = await syncSovereignty({
      solarSystems: esiSystems,
      logger,
    });

    expect(sovCreateMany).not.toHaveBeenCalled();
    expect(sovUpdate).not.toHaveBeenCalled();
    expect(sovDeleteMany).not.toHaveBeenCalled();
    expect(result.affectedAllianceIds).toEqual([]);
  });

  it("ignores a response missing more than one system in twenty", async () => {
    // 20 systems stored; ESI lists only the first 18.
    sovFindMany.mockResolvedValue(
      Array.from({ length: 20 }, (_, i) => toSovereigntyRow(held(i + 1, 10))),
    );
    esiSystems = Array.from({ length: 18 }, (_, i) => held(i + 1, 10));
    knownAllianceIds = [10];

    const result = await syncSovereignty({
      solarSystems: esiSystems,
      logger,
    });

    expect(sovDeleteMany).not.toHaveBeenCalled();
    expect(sovUpdate).not.toHaveBeenCalled();
    expect(result.affectedAllianceIds).toEqual([]);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("too few systems"),
      { systems: 18, stored: 20 },
    );
  });

  it("warns about and skips claims it cannot store", async () => {
    esiSystems = [
      held(1, 10),
      held(2, 99),
      // a faction missing from the Faction table
      { solar_system_id: 3, claim: { faction: { faction_id: 500099 } } },
    ];
    // system 1 is not in our SDE tables yet
    solarSystemFindMany.mockResolvedValue([
      { solarSystemId: 2 },
      { solarSystemId: 3 },
    ]);

    knownAllianceIds = [10];
    const result = await syncSovereignty({
      solarSystems: esiSystems,
      logger,
    });

    expect(sovCreateMany).not.toHaveBeenCalled();
    expect(result.stats.skipped).toBe(3);
    expect(logger.warn).toHaveBeenCalledWith(
      "Skipped sovereignty claims we cannot store yet",
      { solarSystemIds: [1, 2, 3] },
    );
  });

  it("creates the alliances it does not have before it plans", async () => {
    createCorpAndItsRefRecords.mockImplementationOnce(() => {
      knownAllianceIds = [10];
      return Promise.resolve();
    });
    esiSystems = [held(1, 10)];
    const result = await syncSovereignty({ solarSystems: esiSystems, logger });

    expect(createCorpAndItsRefRecords).toHaveBeenCalledWith({
      missingAllianceIds: new Set([10]),
    });
    expect(result.stats).toMatchObject({ added: 1, skipped: 0 });
  });

  it("still writes the other claims when ESI fails for one holder", async () => {
    createCorpAndItsRefRecords.mockRejectedValue(new Error("502"));
    knownAllianceIds = [10];
    absentCorporations.add(98000002);
    esiSystems = [held(1, 10), held(2, 99), held(3, 10, 98000002)];
    const result = await syncSovereignty({ solarSystems: esiSystems, logger });

    expect(sovCreateMany).toHaveBeenCalledWith({
      data: [toSovereigntyRow(held(1, 10))],
    });
    expect(result.stats).toMatchObject({ added: 1, skipped: 2 });
  });
});
