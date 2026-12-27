/**
 * @jest-environment node
 */
import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const queryRaw = jest.fn<(sql: TemplateStringsArray) => Promise<unknown>>();

jest.mock("~/lib/kv", () => ({ redis: {} }));
jest.mock("~/lib/db", () => ({
  prisma: { $queryRaw: (sql: TemplateStringsArray) => queryRaw(sql) },
}));
jest.mock("~/env", () => ({ env: {} }));

/** A fresh copy of the module, whose cache starts empty. */
const loadActions = () => {
  jest.resetModules();
  return require("~/app/status/actions") as typeof import("~/app/status/actions");
};

const groupRelation = {
  table: "Type",
  references: "Group",
  columns: ["groupId"],
  optional: false,
  unique: false,
};

const typeIdColumn = {
  name: "typeId",
  type: "integer",
  primaryKey: true,
  nullable: false,
};

/** What each of the three queries returns. */
const answer = (sql: string) => {
  if (sql.includes("contype = 'f'")) return [groupRelation];
  if (sql.includes("pg_attribute")) {
    return [{ table: "Type", columns: [typeIdColumn] }];
  }
  return [
    // The driver returns bigint as a string.
    { table_name: "Type", estimated_row_count: "52000" },
    { table_name: "Group", estimated_row_count: null },
  ];
};

describe("getDatabaseStatus", () => {
  beforeEach(() => {
    queryRaw.mockReset();
  });

  it("returns the row counts, columns and foreign keys, and caches them", async () => {
    queryRaw.mockImplementation((sql) => Promise.resolve(answer(sql.join(""))));
    const { getDatabaseStatus } = loadActions();

    const status = await getDatabaseStatus();
    expect(status.tables.map(({ name, rowCount }) => [name, rowCount])).toEqual(
      [
        ["Type", 52000],
        ["Group", 0],
      ],
    );
    expect(status.tables.map((table) => table.columns)).toEqual([
      [typeIdColumn],
      [],
    ]);
    expect(status.relations).toEqual([groupRelation]);

    await getDatabaseStatus();
    expect(queryRaw).toHaveBeenCalledTimes(3);
  });

  it("reports a failed query instead of throwing", async () => {
    queryRaw.mockRejectedValue(new Error("connection refused"));
    await expect(loadActions().getDatabaseStatus()).resolves.toMatchObject({
      error: "connection refused",
      tables: [],
      relations: [],
    });
  });
});
