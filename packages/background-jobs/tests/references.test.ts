import {
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type * as References from "../helpers/references";

type Row = Record<string, unknown>;

// An in-memory database that enforces the foreign keys these tests touch, so a
// write in the wrong order fails here as it would in PostgreSQL.
const tables: Record<string, Row[]> = {};
const enforced: Record<string, Record<string, [string, string]>> = {
  Group: { categoryId: ["Category", "categoryId"] },
  Type: {
    groupId: ["Group", "groupId"],
    variationParentTypeId: ["Type", "typeId"],
    factionId: ["Faction", "factionId"],
  },
  Faction: { solarSystemId: ["SolarSystem", "solarSystemId"] },
  SolarSystem: { factionId: ["Faction", "factionId"] },
};
const check = (table: string, row: Row) => {
  for (const [column, [target, id]] of Object.entries(enforced[table] ?? {})) {
    const value = row[column];
    if (value != null && !tables[target]?.some((t) => t[id] === value)) {
      throw new Error(
        `${table}.${column}=${JSON.stringify(value)} violates its key`,
      );
    }
  }
};
const save = (table: string, idField: string, rows: Row[]) => {
  const stored = (tables[table] ??= []);
  for (const row of rows) {
    check(table, row);
    const existing = stored.find((r) => r[idField] === row[idField]);
    if (existing) Object.assign(existing, row);
    else stored.push({ ...row });
  }
  return Promise.resolve();
};

jest.mock("../db", () => ({
  prisma: new Proxy(
    {},
    {
      get: (_, name: string) => {
        const table = name.charAt(0).toUpperCase() + name.slice(1);
        return {
          findMany: ({ where }: { where: Record<string, { in: unknown[] }> }) =>
            Promise.resolve(
              (tables[table] ?? []).filter((row) =>
                Object.entries(where).every(([k, v]) => v.in.includes(row[k])),
              ),
            ),
          createMany: ({ data }: { data: Row[] }) =>
            save(table, `${name}Id`, data),
        };
      },
    },
  ),
}));

const jobs: Record<string, () => Promise<unknown>> = {};
const ran: string[] = [];
const FILLS = {
  "ingest-sde-categories": "Category",
  "ingest-sde-groups": "Group",
  "ingest-sde-factions": "Faction",
  "ingest-sde-solar-systems": "SolarSystem",
};
jest.mock("../index", () => ({
  registry: {
    jobs: Object.entries(FILLS).map(([id, fills]) => ({
      id,
      fills,
      handler: () => {
        ran.push(id);
        return jobs[id]?.() ?? Promise.resolve();
      },
    })),
  },
}));
const createCorpAndItsRefRecords = jest.fn((missing: unknown) =>
  save(
    "Corporation",
    "corporationId",
    [
      ...(missing as { missingCorporationIds: Set<number> })
        .missingCorporationIds,
    ].map((corporationId) => ({ corporationId })),
  ),
);
jest.mock("../helpers/createCorpAndItsRefs", () => ({
  createCorpAndItsRefRecords: (missing: unknown) =>
    createCorpAndItsRefRecords(missing),
}));

const recordComplete = jest.fn(() => Promise.resolve());
const recordSdeIncomplete = jest.fn(() => Promise.resolve(recordComplete));
jest.mock("../jobs/scrape/sde/sdeIngestState", () => ({
  recordSdeIncomplete: () => recordSdeIncomplete(),
}));

let references: typeof References;
beforeAll(async () => {
  references = await import("../helpers/references");
});

const write = (table: string, idField: string, rows: Row[]) =>
  references.writeWithReferences(table, rows, (r) => save(table, idField, r));

let warn: jest.SpiedFunction<typeof console.warn>;

beforeEach(() => {
  for (const key of Object.keys(tables)) tables[key] = [];
  for (const key of Object.keys(jobs)) Reflect.deleteProperty(jobs, key);
  ran.length = 0;
  jest.spyOn(console, "log").mockImplementation(() => undefined);
  warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
  createCorpAndItsRefRecords.mockClear();
  recordSdeIncomplete.mockClear();
  recordComplete.mockClear();
  jobs["ingest-sde-categories"] = () =>
    write("Category", "categoryId", [{ categoryId: 6 }]);
  jobs["ingest-sde-groups"] = () =>
    write("Group", "groupId", [{ groupId: 25, categoryId: 6 }]);
});

describe("writeWithReferences", () => {
  it("runs the jobs that fill what is missing, however deep, before it writes", async () => {
    await write("Type", "typeId", [{ typeId: 587, groupId: 25 }]);

    expect(ran).toEqual(["ingest-sde-groups", "ingest-sde-categories"]);
    expect(tables.Type).toEqual([{ typeId: 587, groupId: 25 }]);
  });

  it("runs nothing, and writes once, when everything is there", async () => {
    tables.Group = [{ groupId: 25 }];
    const once = jest.fn((_rows: Row[]) => Promise.resolve("stats"));
    await expect(
      references.writeWithReferences(
        "Type",
        [{ typeId: 587, groupId: 25, factionId: null }],
        once,
      ),
    ).resolves.toBe("stats");
    expect(ran).toEqual([]);
    expect(once).toHaveBeenCalledTimes(1);
  });

  it("sets a reference to another row of the same table in a second write", async () => {
    tables.Group = [{ groupId: 25 }];
    await write("Type", "typeId", [
      { typeId: 11, groupId: 25, variationParentTypeId: 12 },
      { typeId: 12, groupId: 25, variationParentTypeId: null },
    ]);
    // Its own rows were just written, so the types job is not run for them.
    expect(ran).toEqual([]);
    expect(tables.Type?.[0]).toMatchObject({ variationParentTypeId: 12 });
  });

  it("completes two tables that point at each other", async () => {
    jobs["ingest-sde-solar-systems"] = () =>
      references.writeWithReferences(
        "SolarSystem",
        [{ solarSystemId: 30, factionId: 5 }],
        (rows) => save("SolarSystem", "solarSystemId", rows),
      );
    await write("Faction", "factionId", [{ factionId: 5, solarSystemId: 30 }]);

    expect(ran).toEqual(["ingest-sde-solar-systems"]);
    expect(tables.Faction).toEqual([{ factionId: 5, solarSystemId: 30 }]);
    expect(tables.SolarSystem).toEqual([{ solarSystemId: 30, factionId: 5 }]);
  });

  it("creates missing corporations one by one, not through a job", async () => {
    await write("Faction", "factionId", [{ factionId: 5, corporationId: 98 }]);
    expect(createCorpAndItsRefRecords).toHaveBeenCalledWith({
      missingCorporationIds: new Set([98]),
    });
    expect(tables.Faction).toEqual([{ factionId: 5, corporationId: 98 }]);
  });

  it("leaves out a row whose required reference exists nowhere, and says so", async () => {
    await write("Type", "typeId", [
      { typeId: 587, groupId: 25 },
      { typeId: 588, groupId: 999 },
    ]);
    expect(tables.Type?.map((row) => row.typeId)).toEqual([587]);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("Type.groupId: 1 Group ids exist nowhere"),
      [999],
    );
  });

  it("stores null, and says so, for a nullable reference that exists nowhere", async () => {
    tables.Group = [{ groupId: 25 }];
    await write("Type", "typeId", [
      { typeId: 587, groupId: 25, factionId: 404 },
    ]);
    expect(ran).toEqual(["ingest-sde-factions"]);
    expect(tables.Type).toEqual([
      { typeId: 587, groupId: 25, factionId: null },
    ]);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("Type.factionId: 1 Faction ids exist nowhere"),
      [404],
    );
  });

  it("counts the SDE as incomplete until the second writes are done", async () => {
    const rows = [{ factionId: 5, solarSystemId: 30 }];
    jobs["ingest-sde-solar-systems"] = () => {
      expect(recordComplete).not.toHaveBeenCalled();
      return save("SolarSystem", "solarSystemId", [{ solarSystemId: 30 }]);
    };
    await write("Faction", "factionId", rows);
    expect(recordSdeIncomplete).toHaveBeenCalledTimes(1);
    expect(recordComplete).toHaveBeenCalledTimes(1);

    await write("Faction", "factionId", rows);
    expect(recordSdeIncomplete).toHaveBeenCalledTimes(1);
  });

  it("leaves the SDE incomplete when a second write never happens", async () => {
    jobs["ingest-sde-solar-systems"] = () => Promise.reject(new Error("died"));
    await expect(
      write("Faction", "factionId", [{ factionId: 5, solarSystemId: 30 }]),
    ).rejects.toThrow("died");
    expect(recordSdeIncomplete).toHaveBeenCalledTimes(1);
    expect(recordComplete).not.toHaveBeenCalled();
  });

  it("fails rather than running a job inside itself", async () => {
    jobs["ingest-sde-groups"] = () =>
      write("Type", "typeId", [{ typeId: 1, groupId: 25 }]);
    await expect(
      write("Type", "typeId", [{ typeId: 587, groupId: 25 }]),
    ).rejects.toThrow("ingest-sde-groups needs rows");
  });

  it("starts afresh after a failure", async () => {
    jobs["ingest-sde-groups"] = () => Promise.reject(new Error("no archive"));
    const rows = [{ typeId: 587, groupId: 25 }];
    await expect(write("Type", "typeId", rows)).rejects.toThrow("no archive");
    jobs["ingest-sde-groups"] = () =>
      write("Group", "groupId", [{ groupId: 25, categoryId: 6 }]);
    await write("Type", "typeId", rows);
    expect(tables.Type).toEqual(rows);
  });

  it("writes a table without foreign keys as it is", async () => {
    const plain = jest.fn((_rows: Row[], _isSecondWrite: boolean) =>
      Promise.resolve(),
    );
    await references.writeWithReferences(undefined, [{ id: 1 }], plain);
    expect(plain).toHaveBeenCalledWith([{ id: 1 }], false);
  });
});

describe("fillReferences", () => {
  it("fills what it can and returns the rest", async () => {
    await expect(
      references.fillReferences("Group", [25, 999]),
    ).resolves.toEqual(new Set([999]));
    expect(tables.Group).toHaveLength(1);
  });
});
