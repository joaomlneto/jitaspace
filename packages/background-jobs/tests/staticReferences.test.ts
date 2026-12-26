import {
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type { ensureReferences as EnsureReferences } from "../helpers/ensureReferences";
import type {
  createPlaceholderTypes as CreatePlaceholderTypes,
  ensureStaticRows as EnsureStaticRows,
} from "../helpers/staticReferences";

type Row = Record<string, unknown>;
let stored: Record<string, number[]>;
const created: [string, Row[]][] = [];

jest.mock("../db", () => ({
  prisma: new Proxy(
    {},
    {
      get: (_, name: string) => ({
        findMany: ({ where }: { where: Record<string, { in: number[] }> }) => {
          const [idField, { in: ids }] = Object.entries(where)[0]!;
          return Promise.resolve(
            ids
              .filter((id) => stored[name]?.includes(id))
              .map((id) => ({ [idField]: id })),
          );
        },
        createMany: ({ data }: { data: Row[] }) => {
          created.push([name, data]);
          return Promise.resolve();
        },
      }),
    },
  ),
}));

const records: Record<string, Row> = {
  "types/587": {
    name: { en: "Rifter" },
    groupID: 25,
    published: true,
    mass: 1_067_000,
    iconID: 9,
  },
  "groups/25": { name: { en: "Frigate" }, categoryID: 6, published: true },
  "categories/6": { name: { en: "Ship" }, published: true },
  "groups/0": { name: { en: "#System" }, categoryID: 0, published: false },
  "categories/0": { name: { en: "#System" }, published: false },
  "mapSolarSystems/30": {
    name: { en: "Jita" },
    constellationID: 20,
    securityStatus: 0.9,
  },
};
const fetchSdeRecord = jest.fn((table: string, key: number) => {
  const record = records[`${table}/${key}`];
  return record
    ? Promise.resolve(record)
    : Promise.reject(
        Object.assign(new Error("Not found"), {
          isAxiosError: true,
          response: { status: 404 },
        }),
      );
});
jest.mock("@jitaspace/sde-client", () => ({
  fetchSdeRecord: (table: string, key: number) => fetchSdeRecord(table, key),
}));
const createCorpAndItsRefRecords = jest.fn((_missing: unknown) =>
  Promise.resolve(),
);
jest.mock("../helpers/createCorpAndItsRefs", () => ({
  createCorpAndItsRefRecords: (missing: unknown) =>
    createCorpAndItsRefRecords(missing),
}));

let ensureStaticRows: typeof EnsureStaticRows;
let createPlaceholderTypes: typeof CreatePlaceholderTypes;
let ensureReferences: typeof EnsureReferences;
beforeAll(async () => {
  ({ createPlaceholderTypes, ensureStaticRows } =
    await import("../helpers/staticReferences"));
  ({ ensureReferences } = await import("../helpers/ensureReferences"));
});

beforeEach(() => {
  jest.spyOn(console, "log").mockImplementation(() => undefined);
  jest.clearAllMocks();
  created.length = 0;
  stored = {};
});

describe("ensureStaticRows", () => {
  it("creates a missing type after the group and category it needs", async () => {
    await expect(ensureStaticRows("Type", [587])).resolves.toEqual(new Set());
    expect(created.map(([table]) => table)).toEqual([
      "category",
      "group",
      "type",
    ]);
    expect(created[2]?.[1]).toEqual([
      expect.objectContaining({
        typeId: 587,
        name: "Rifter",
        groupId: 25,
        published: true,
        mass: 1_067_000,
        // An icon we do not have yet: the ingest sets it.
        iconId: null,
      }),
    ]);
  });

  it("asks the SDE for nothing we already have", async () => {
    stored = { solarSystem: [30] };
    await ensureStaticRows("SolarSystem", [30, 30]);
    expect(fetchSdeRecord).not.toHaveBeenCalled();
    expect(created).toEqual([]);
  });

  it("returns the ids the SDE does not have", async () => {
    stored = { constellation: [20] };
    await expect(ensureStaticRows("SolarSystem", [30, 31])).resolves.toEqual(
      new Set([31]),
    );
    expect(created.map(([table]) => table)).toEqual(["solarSystem"]);
  });

  it("rejects a table it cannot create rows of", async () => {
    await expect(ensureStaticRows("Icon", [1])).rejects.toThrow("one by one");
  });
});

describe("createPlaceholderTypes", () => {
  it("creates nameless, deleted types, and the group they go in", async () => {
    const warn = jest
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    await createPlaceholderTypes(new Set([999_999]));
    expect(created.map(([table]) => table)).toEqual([
      "category",
      "group",
      "type",
    ]);
    expect(created[2]?.[1]).toEqual([
      {
        typeId: 999_999,
        name: "",
        description: "",
        groupId: 0,
        published: false,
        isDeleted: true,
      },
    ]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("does nothing when no type is missing", async () => {
    await createPlaceholderTypes(new Set());
    expect(created).toEqual([]);
  });
});

describe("ensureReferences", () => {
  it("creates what is missing of everything the table points at", async () => {
    stored = { alliance: [99], faction: [5], constellation: [20] };
    await ensureReferences("SolarSystemSovereignty", [
      { solarSystemId: 30, allianceId: 99, corporationId: 98, factionId: null },
      {
        solarSystemId: 30,
        allianceId: null,
        corporationId: null,
        factionId: 5,
      },
    ]);
    expect(created.map(([table]) => table)).toEqual(["solarSystem"]);
    expect(createCorpAndItsRefRecords.mock.calls).toEqual([
      [{ missingCorporationIds: new Set([98]) }],
    ]);
  });

  it("returns the ids that exist nowhere", async () => {
    const missing = await ensureReferences("TypeAttribute", [{ typeId: 1 }]);
    expect(missing.get("Type")).toEqual(new Set([1]));
  });

  it("ignores a target no row points at, even one it cannot create", async () => {
    const rows = [{ solarSystemId: 30, incursionId: undefined }];
    stored = { solarSystem: [30] };
    await expect(
      ensureReferences("IncursionSolarSystem", rows),
    ).resolves.toEqual(new Map([["SolarSystem", new Set()]]));
  });

  it("creates the factions the SDE has, and returns the others", async () => {
    records["factions/5"] = {};
    createCorpAndItsRefRecords.mockImplementationOnce(() => {
      stored = { faction: [5] };
      return Promise.resolve();
    });
    const missing = await ensureReferences("SolarSystemSovereignty", [
      { factionId: 5 },
      { factionId: 404 },
    ]);
    expect(createCorpAndItsRefRecords.mock.calls).toEqual([
      [{ missingFactionIds: new Set([5]) }],
    ]);
    expect(missing.get("Faction")).toEqual(new Set([404]));
  });

  it("does not look for a faction the SDE does not have", async () => {
    await ensureReferences("SolarSystemSovereignty", [{ factionId: 404 }]);
    expect(createCorpAndItsRefRecords).not.toHaveBeenCalled();
  });

  it("rejects a table that points at one it cannot create rows of", async () => {
    await expect(
      ensureReferences("FighterAbility", [{ iconId: 9 }]),
    ).rejects.toThrow("Nothing is known to fill Icon");
  });
});
