/** @jest-environment node */
import { beforeEach, describe, expect, it, jest } from "@jest/globals";

import type * as RouteModule from "../app/api/dogma/required-skills/route";

const mockFindMany =
  jest.fn<
    (args: {
      where: { typeId: { in: number[] } };
    }) => Promise<{ typeId: number; attributeId: number; value: number }[]>
  >();
jest.mock("~/lib/db", () => ({
  prisma: {
    typeAttribute: {
      findMany: (args: { where: { typeId: { in: number[] } } }) =>
        mockFindMany(args),
    },
  },
}));

const get = (types: string) =>
  (require("../app/api/dogma/required-skills/route") as typeof RouteModule).GET(
    new Request(
      `https://www.jita.space/api/dogma/required-skills?types=${types}`,
    ),
  );

beforeEach(() => {
  mockFindMany.mockReset().mockResolvedValue([
    { typeId: 587, attributeId: 182, value: 3329 },
    { typeId: 587, attributeId: 277, value: 1 },
    { typeId: 2, attributeId: 182, value: 3329 },
    { typeId: 2, attributeId: 277, value: 4 },
    { typeId: 2, attributeId: 183, value: 3300 },
    { typeId: 2, attributeId: 278, value: 2 },
  ]);
});

describe("GET /api/dogma/required-skills", () => {
  it("gives the highest level any of the types needs", async () => {
    const response = await get("587,2");
    expect(await response.json()).toEqual({ 3329: 4, 3300: 2 });
    expect(response.headers.get("Cache-Control")).toContain("s-maxage");
  });

  it("reads each type once, in one order", async () => {
    await get("587,2,587");
    expect(mockFindMany.mock.calls[0]?.[0].where.typeId).toEqual({
      in: [2, 587],
    });
  });

  it.each(["", "abc", "587,", "-1", Array(256).fill("1").join(",")])(
    "refuses %p",
    async (types) => {
      expect((await get(types)).status).toBe(400);
      expect(mockFindMany).not.toHaveBeenCalled();
    },
  );
});
