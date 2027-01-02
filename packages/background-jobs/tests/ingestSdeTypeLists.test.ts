import {
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type { SdeRecord } from "@jitaspace/sde-utils";

import type { ingestSdeTypeLists as IngestSdeTypeLists } from "../jobs/scrape/sde/ingestSdeTypeLists";
import type { StoredTypeList } from "../jobs/scrape/sde/typeListTransforms";

// @swc/jest doesn't hoist jest.mock, so the mocks are declared first and the
// job is imported lazily.
const steps: string[] = [];
const findMany = jest.fn<(args: unknown) => Promise<StoredTypeList[]>>();
const updateMany = jest.fn<(args: unknown) => Promise<unknown>>();
const loadSdeFiles = jest.fn<() => Promise<SdeRecord>>();
const ingestSdeTable = jest.fn<(args: unknown) => Promise<unknown>>();
const ingestSdeCompositeTable =
  jest.fn<(args: { rows: unknown[] }) => Promise<unknown>>();

jest.mock("../db", () => ({
  prisma: { typeList: { findMany, updateMany }, typeListEntry: {} },
}));
jest.mock("../helpers", () => ({
  ingestSdeTable,
  ingestSdeCompositeTable,
  loadSdeFiles,
}));

let ingestSdeTypeLists: typeof IngestSdeTypeLists;
beforeAll(async () => {
  ({ ingestSdeTypeLists } =
    await import("../jobs/scrape/sde/ingestSdeTypeLists"));
});

const stored: StoredTypeList = {
  typeListId: 1,
  name: "Allowed",
  displayName: "Allowed ships",
  displayDescription: null,
  entries: [
    { included: true, refType: "group", refId: 25 },
    { included: true, refType: "group", refId: 26 },
    { included: false, refType: "type", refId: 587 },
  ],
};
/** The same list as typeLists.yaml has it, in another order and with a repeat. */
const record = {
  name: "Allowed",
  displayName: { en: "Allowed ships", de: "Erlaubt" },
  includedGroupIDs: [26, 25, 25],
  excludedTypeIDs: [587],
};

const run = (records: Record<string, unknown>) => {
  loadSdeFiles.mockResolvedValue({ "typeLists.yaml": records });
  return ingestSdeTypeLists.handler(
    {} as Parameters<typeof ingestSdeTypeLists.handler>[0],
  );
};

beforeEach(() => {
  steps.length = 0;
  findMany.mockResolvedValue([stored]);
  updateMany.mockImplementation(() => {
    steps.push("clear");
    return Promise.resolve({});
  });
  ingestSdeTable.mockImplementation(() => {
    steps.push("lists");
    return Promise.resolve({});
  });
  ingestSdeCompositeTable.mockImplementation(() => {
    steps.push("entries");
    return Promise.resolve({});
  });
});

describe("ingest-sde-type-lists", () => {
  it("keeps the description of a list that did not change", async () => {
    await expect(run({ 1: record })).resolves.toMatchObject({
      outdatedDescriptions: [],
    });
    expect(updateMany).not.toHaveBeenCalled();
  });

  it.each([
    ["a new rule", { ...record, includedCategoryIDs: [6] }],
    ["a removed rule", { ...record, excludedTypeIDs: undefined }],
    [
      "a rule that now excludes",
      { ...record, includedGroupIDs: [25], excludedGroupIDs: [26] },
    ],
    ["a new internal name", { ...record, name: "Forbidden" }],
    ["a new display name", { ...record, displayName: { en: "Ships" } }],
    ["a first CCP text", { ...record, displayDescription: { en: "Ships" } }],
  ])("clears the description after %s", async (_, changed) => {
    await run({ 1: changed });
    expect(updateMany).toHaveBeenCalledWith({
      where: { typeListId: { in: [1] } },
      data: { customDescription: null },
    });
    // First, so that a run which dies while writing still finds the change
    // when it is retried.
    expect(steps).toEqual(["clear", "lists", "entries"]);
  });

  it("leaves lists the SDE dropped, or that have no description, alone", async () => {
    await run({ 2: record });
    expect(updateMany).not.toHaveBeenCalled();
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { customDescription: { not: null } } }),
    );
  });

  it("writes one entry per rule", async () => {
    await run({
      7: { name: "x", includedTypeIDs: [1], excludedGroupIDs: [2] },
    });
    expect(ingestSdeCompositeTable.mock.calls[0]?.[0].rows).toEqual([
      {
        typeListId: 7,
        included: true,
        refType: "type",
        refId: 1,
        isDeleted: false,
      },
      {
        typeListId: 7,
        included: false,
        refType: "group",
        refId: 2,
        isDeleted: false,
      },
    ]);
  });
});
