import {
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type * as PublicContractsDb from "../helpers/publicContractsDb";

// @swc/jest doesn't hoist jest.mock, so the state the factories close over is
// declared first and the helper is imported lazily in beforeAll.
const none = { findMany: () => Promise.resolve([]) };
jest.mock("../db", () => ({
  prisma: {
    alliance: { findMany: () => Promise.resolve([{ allianceId: 1 }]) },
    character: none,
    corporation: none,
    station: none,
  },
}));

const created: unknown[] = [];
jest.mock("../helpers/createCorpAndItsRefs", () => ({
  createCorpAndItsRefRecords: (missing: unknown) => {
    created.push(missing);
    return Promise.resolve();
  },
}));

let names: Record<number, string>;
const named: number[] = [];
jest.mock("../helpers/refResolution", () => ({
  esiNameOf: (id: number) => {
    named.push(id);
    return Promise.resolve(names[id] ?? null);
  },
}));

let ensureReferences: typeof PublicContractsDb.ensureReferences;
beforeAll(async () => {
  ({ ensureReferences } = await import("../helpers/publicContractsDb"));
});
beforeEach(() => {
  created.length = 0;
  named.length = 0;
  names = { 2: "Closed Alliance" };
});

describe("ensureReferences, for alliances", () => {
  it("creates only those the database lacks, each once", async () => {
    await expect(ensureReferences({ allianceIds: [1, 2, 2] })).resolves.toBe(1);
    expect(named).toEqual([2]);
    expect(created).toEqual([
      expect.objectContaining({ missingAllianceIds: new Set([2]) }),
    ]);
  });

  it("asks ESI nothing when the database has them all", async () => {
    await expect(ensureReferences({ allianceIds: [1] })).resolves.toBe(0);
    expect(named).toEqual([]);
    expect(created).toEqual([]);
  });

  it("fails on one ESI has no name for rather than store it blank", async () => {
    await expect(ensureReferences({ allianceIds: [2, 3] })).rejects.toThrow(
      "ESI does not know alliance 3",
    );
    expect(created).toEqual([]);
  });
});
