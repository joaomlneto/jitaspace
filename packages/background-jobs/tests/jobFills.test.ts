import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, jest } from "@jest/globals";

import { TABLES } from "@jitaspace/db/prisma/references";

import type { JobDefinition } from "../core";
import type { registry as Registry } from "../jobs";
import { isCreatedById } from "../helpers/ensureReferences";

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

let filled: string[];
let sdeIngests: JobDefinition[];
beforeAll(async () => {
  const { registry } = (await import("../jobs")) as {
    registry: typeof Registry;
  };
  sdeIngests = registry.jobs.filter((j) => j.id.startsWith("ingest-sde-"));
  filled = registry.jobs.flatMap((job) => job.fills ?? []);
});

/** Every table the SDE ingests write, from their source. */
const ingestedTables = () => {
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

describe("what fills each table", () => {
  it("is one job at most", () => {
    expect(filled).toEqual([...new Set(filled)]);
  });

  it("is known for every table an SDE ingest points at", () => {
    const tables = ingestedTables();
    expect(tables.length).toBeGreaterThan(100);
    const unfilled = tables.flatMap((table) =>
      Object.values(TABLES[table]?.references ?? {})
        .map((reference) => reference.table)
        .filter((target) => !filled.includes(target) && !isCreatedById(target)),
    );
    expect(unfilled).toEqual([]);
  });

  it("runs on a machine that can hold every SDE ingest it may start", () => {
    const small = sdeIngests.filter((job) => job.machine !== "medium-2x");
    expect(sdeIngests.length).toBeGreaterThan(80);
    expect(small.map((job) => job.id)).toEqual([]);
  });

  it("can run in some order: no required references form a cycle", () => {
    const visit = (table: string, path: string[]) => {
      expect(path).not.toContain(table);
      // createCorpAndItsRefRecords creates these together with what they need.
      if (isCreatedById(table)) return;
      for (const target of Object.values(TABLES[table]?.references ?? {})) {
        if (target.required) visit(target.table, [...path, table]);
      }
    };
    for (const table of filled) visit(table, []);
  });
});
