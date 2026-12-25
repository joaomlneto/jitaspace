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

describe("getDatabaseStatus", () => {
  beforeEach(() => {
    queryRaw.mockReset();
  });

  it("returns the row counts and the foreign keys, and caches them", async () => {
    queryRaw.mockImplementation((sql) =>
      Promise.resolve(
        sql.join("").includes("pg_constraint")
          ? [groupRelation]
          : [
              // The driver returns bigint as a string.
              { table_name: "Type", estimated_row_count: "52000" },
              { table_name: "Group", estimated_row_count: null },
            ],
      ),
    );
    const { getDatabaseStatus } = loadActions();

    const status = await getDatabaseStatus();
    expect(status.tables.map(({ name, rowCount }) => [name, rowCount])).toEqual(
      [
        ["Type", 52000],
        ["Group", 0],
      ],
    );
    expect(status.relations).toEqual([groupRelation]);

    await getDatabaseStatus();
    expect(queryRaw).toHaveBeenCalledTimes(2);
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
