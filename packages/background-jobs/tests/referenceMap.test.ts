import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, jest } from "@jest/globals";

import type { registry as Registry } from "../jobs";
import { REFERENCES, referenceTarget } from "../helpers/referenceMap";

jest.mock("../kv", () => ({ getKv: jest.fn(), getRedis: jest.fn() }));
jest.mock("../db", () => ({ prisma: {}, Prisma: {} }));
jest.mock("../discord", () => ({ postUpdateCard: jest.fn() }));
jest.mock("@jitaspace/esi-client", () => ({}));
jest.mock("@jitaspace/zkillboard-client", () => ({}));
jest.mock("@jitaspace/sde-utils", () => ({ sdeInputFiles: {} }));
jest.mock("p-limit", () => ({
  __esModule: true,
  default: () => (fn: () => unknown) => fn(),
}));

let registry: typeof Registry;
beforeAll(async () => {
  ({ registry } = await import("../jobs"));
});

const schema = readFileSync(
  join(__dirname, "../../db/prisma/schema.prisma"),
  "utf8",
);
const models = new Map(
  [...schema.matchAll(/^model (\w+) \{\n(.*?)^\}/gms)].map((m) => [
    m[1] ?? "",
    m[2] ?? "",
  ]),
);

/** column → target of every single-column foreign key, `?` when nullable. */
const foreignKeys = (model: string) => {
  const body = models.get(model) ?? "";
  return Object.fromEntries(
    [
      ...body.matchAll(
        /^\s+\w+\s+(\w+)\??\s+@relation\([^\n]*?fields: \[(\w+)\]/gm,
      ),
    ].map(([, target = "", column = ""]) => {
      const nullable = new RegExp(String.raw`^\s+${column}\s+\w+\?`, "m");
      return [column, target + (nullable.test(body) ? "?" : "")];
    }),
  );
};

const primaryKey = (model: string) =>
  /^\s+(\w+)\s.*@id\b/m.exec(models.get(model) ?? "")?.[1];

/** Every table the SDE ingests write, from their source. */
const ingestedModels = () => {
  const dir = join(__dirname, "../jobs/scrape/sde");
  const names = readdirSync(dir)
    .filter((file) => file.startsWith("ingestSde"))
    .flatMap((file) => [
      ...readFileSync(join(dir, file), "utf8").matchAll(
        /delegate: prisma\.(\w+)|^ {6}prisma\.(\w+),$/gm,
      ),
    ])
    .map((m) => m[1] ?? m[2] ?? "");
  return [...new Set(names)].map((n) => n.charAt(0).toUpperCase() + n.slice(1));
};

/** Rows of these tables are only ever created together with what they point at. */
const CREATED_TOGETHER = new Set(["Incursion"]);

describe("REFERENCES", () => {
  it("lists exactly the foreign keys schema.prisma declares", () => {
    for (const [table, columns] of Object.entries(REFERENCES)) {
      const declared = Object.fromEntries(
        Object.entries(foreignKeys(table)).filter(
          ([, target]) => !CREATED_TOGETHER.has(target),
        ),
      );
      expect({ table, columns }).toEqual({ table, columns: declared });
    }
  });

  it("covers every table the SDE ingests write that has a foreign key", () => {
    const written = ingestedModels();
    expect(written.length).toBeGreaterThan(100);
    const uncovered = written.filter(
      (model) =>
        Object.keys(foreignKeys(model)).length > 0 && !(model in REFERENCES),
    );
    expect(uncovered).toEqual([]);
  });

  it("can fill every table it points at", () => {
    const targets = new Set(
      Object.values(REFERENCES).flatMap((columns) =>
        Object.values(columns).map((target) => target.replace("?", "")),
      ),
    );
    for (const table of targets) {
      const { idField, filledBy } = referenceTarget(table);
      expect({ table, idField }).toEqual({ table, idField: primaryKey(table) });
      if ("job" in filledBy) {
        expect(registry.get(filledBy.job).id).toBe(filledBy.job);
      }
    }
  });

  it("has no cycle of required references, which no order could fill", () => {
    const visit = (table: string, path: string[]) => {
      expect(path).not.toContain(table);
      for (const target of Object.values(REFERENCES[table] ?? {})) {
        if (!target.endsWith("?")) visit(target, [...path, table]);
      }
    };
    // What ESI fills is created as a whole by createCorpAndItsRefRecords.
    for (const table of Object.keys(REFERENCES)) {
      if (!["Character", "Corporation", "Alliance"].includes(table)) {
        for (const target of Object.values(REFERENCES[table] ?? {})) {
          if (!target.endsWith("?") && target !== "Character") {
            visit(target, [table]);
          }
        }
      }
    }
  });

  it("rejects a table nothing fills", () => {
    expect(() => referenceTarget("Nope")).toThrow("Nothing is known to fill");
  });
});
