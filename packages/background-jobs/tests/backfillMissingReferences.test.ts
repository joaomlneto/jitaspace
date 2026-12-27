import {
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type { backfillMissingReferences as Backfill } from "../jobs/backfillMissingReferences";

let enforced: string[] = [];
/** Orphaned ids per `Table.column`. */
let orphans: Record<string, number[]> = {};
const looked: string[] = [];

jest.mock("../db", () => ({
  Prisma: { raw: (text: string) => text },
  prisma: {
    $queryRaw: (strings: TemplateStringsArray, ...values: string[]) => {
      if (strings.join("").includes("pg_constraint")) {
        return Promise.resolve(enforced.map((column) => ({ column })));
      }
      const [column = "", table = ""] = values.map((v) =>
        v.replaceAll('"', ""),
      );
      looked.push(`${table}.${column}`);
      return Promise.resolve(
        (orphans[`${table}.${column}`] ?? []).map((id) => ({ id })),
      );
    },
  },
}));

const nowhere = new Set([999]);
const fillReferences = jest.fn((_target: string, ids: Iterable<number>) =>
  Promise.resolve(new Set([...ids].filter((id) => nowhere.has(id)))),
);
jest.mock("../helpers/references.ts", () => ({
  jobFilling: (target: string) =>
    Promise.resolve(target === "Corporation" ? undefined : { id: "a-job" }),
  fillReferences: (target: string, ids: Iterable<number>) =>
    fillReferences(target, ids),
}));

const createPlaceholderTypes = jest.fn((_ids: Iterable<number>) =>
  Promise.resolve(),
);
jest.mock("../helpers/staticReferences.ts", () => ({
  createPlaceholderTypes: (ids: Iterable<number>) =>
    createPlaceholderTypes(ids),
}));

let backfill: typeof Backfill;
beforeAll(async () => {
  ({ backfillMissingReferences: backfill } =
    await import("../jobs/backfillMissingReferences"));
});

const logger = {
  debug: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
};
const run = () => backfill.handler({ payload: {}, logger } as never);

beforeEach(() => {
  jest.clearAllMocks();
  enforced = [];
  orphans = {};
  looked.length = 0;
});

describe("backfill-missing-references", () => {
  it("creates what is missing and returns the ids that exist nowhere", async () => {
    orphans = { "Type.groupId": [25, 999], "Mission.agentTypeId": [77] };
    await expect(run()).resolves.toEqual({
      stats: { created: { "Type.groupId": 1, "Mission.agentTypeId": 1 } },
      unresolved: { "Type.groupId": [999] },
    });
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  it("gives rows that require a type nobody knows a placeholder", async () => {
    orphans = {
      "InsurancePrice.typeId": [587, 999],
      // Nullable, so it can be cleared instead.
      "Type.variationParentTypeId": [999],
    };
    await expect(run()).resolves.toEqual({
      stats: {
        created: {
          "InsurancePrice.typeId": 2,
          "Type.variationParentTypeId": 0,
        },
      },
      unresolved: { "Type.variationParentTypeId": [999] },
    });
    expect(createPlaceholderTypes.mock.calls).toEqual([[[999]]]);
  });

  it("does not look at columns whose key is already enforced", async () => {
    enforced = ["Type.groupId"];
    await run();
    expect(looked).not.toContain("Type.groupId");
    expect(looked).toContain("Type.marketGroupId");
  });

  it("asks ESI for a batch at a time, and a job for everything at once", async () => {
    const ids = Array.from({ length: 450 }, (_, i) => 98_000_000 + i);
    orphans = {
      "SolarSystemSovereigntyPeriod.corporationId": ids,
      "Type.iconId": ids,
    };
    await run();
    const sizes = (target: string) =>
      fillReferences.mock.calls
        .filter(([name]) => name === target)
        .map(([, batch]) => [...batch].length);
    expect(sizes("Corporation")).toEqual([200, 200, 50]);
    expect(sizes("Icon")).toEqual([450]);
  });

  it("does nothing when nothing is missing", async () => {
    await expect(run()).resolves.toEqual({
      stats: { created: {} },
      unresolved: {},
    });
    expect(fillReferences).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });
});
