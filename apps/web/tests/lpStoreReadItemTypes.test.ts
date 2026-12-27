import {
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type * as ReadItemTypes from "../app/lp-store/readItemTypes";

const typeFindMany =
  jest.fn<(args?: unknown) => Promise<Record<string, unknown>[]>>();

jest.mock("~/lib/db", () => ({
  prisma: { type: { findMany: (args?: unknown) => typeFindMany(args) } },
}));

const group = {
  groupId: 1,
  name: "Group",
  category: { categoryId: 9, name: "Blueprint" },
};

describe("readLpStoreItemTypes", () => {
  let readLpStoreItemTypes: typeof ReadItemTypes.readLpStoreItemTypes;

  // Imported here: SWC does not hoist a mock made with `@jest/globals`' `jest`.
  beforeAll(async () => {
    ({ readLpStoreItemTypes } = await import("../app/lp-store/readItemTypes"));
  });

  beforeEach(() => {
    typeFindMany.mockReset();
  });

  it("says what a blueprint builds and from what", async () => {
    typeFindMany.mockResolvedValue([
      {
        typeId: 15940,
        name: "Smartbomb Blueprint",
        group,
        blueprint: {
          activities: [
            {
              products: [
                {
                  quantity: 1,
                  productType: { typeId: 15939, name: "Smartbomb" },
                },
              ],
              materials: [{ materialTypeId: 34, quantity: 500 }],
            },
          ],
        },
      },
    ]);

    await expect(readLpStoreItemTypes([15940])).resolves.toEqual([
      {
        typeId: 15940,
        name: "Smartbomb Blueprint",
        group,
        blueprint: {
          product: { typeId: 15939, name: "Smartbomb", quantity: 1 },
          materials: [{ typeId: 34, quantity: 500 }],
        },
      },
    ]);
  });

  it.each([
    ["is not a blueprint", null],
    ["cannot be manufactured from", { activities: [] }],
    ["builds nothing", { activities: [{ products: [], materials: [] }] }],
  ])(
    "leaves the blueprint out of an item that %s",
    async (_case, blueprint) => {
      typeFindMany.mockResolvedValue([
        { typeId: 34, name: "Tritanium", group, blueprint },
      ]);

      const [type] = await readLpStoreItemTypes([34]);
      // Absent, not undefined: the pages send thousands of these to the browser.
      expect(Object.keys(type!)).toEqual(["typeId", "name", "group"]);
    },
  );

  it("does not hide a failed query", async () => {
    typeFindMany.mockRejectedValue(new Error("db down"));
    await expect(readLpStoreItemTypes([34])).rejects.toThrow("db down");
  });
});
