/**
 * @jest-environment node
 */
import { beforeEach, describe, expect, it, jest } from "@jest/globals";

// Type-only import: erased at runtime; the module is required after the mocks.
import type * as DungeonNamesRoute from "~/app/api/history/dungeon-names/route";

// Exercises GET /api/history/dungeon-names through ~/lib/dungeon-names with
// both databases stubbed. `"use cache"` is inert under Jest.

const findEntities = jest.fn<(args: unknown) => Promise<unknown>>();
jest.mock("@jitaspace/db-builds", () => ({
  buildsDb: { entity: { findMany: (args: unknown) => findEntities(args) } },
}));
const findDungeons = jest.fn<(args: unknown) => Promise<unknown>>();
jest.mock("~/lib/db", () => ({
  prisma: { dungeon: { findMany: (args: unknown) => findDungeons(args) } },
}));
jest.mock("next/cache", () => ({
  cacheLife: () => undefined,
  cacheTag: () => undefined,
}));
const connection = jest.fn(() => Promise.resolve());
jest.mock("next/server", () => ({ connection: () => connection() }));

// Lazy-require after jest.mock: next/jest (SWC) does not hoist jest.mock.
const { GET } =
  require("~/app/api/history/dungeon-names/route") as typeof DungeonNamesRoute;

beforeEach(() => {
  findEntities.mockReset().mockResolvedValue([
    { eveId: 43, name: "Pith Merchant Depot" },
    { eveId: 184, name: "Seek and Destroy" },
    { eveId: 700, name: "" },
  ]);
  findDungeons.mockReset().mockResolvedValue([{ dungeonId: 43 }]);
  connection.mockClear();
});

describe("GET /api/history/dungeon-names", () => {
  it("names only the dungeons the SDE does not describe", async () => {
    const response = await GET();

    expect(await response.json()).toEqual({ 184: "Seek and Destroy" });
    expect(response.headers.get("Cache-Control")).toContain("s-maxage");
    expect(findEntities).toHaveBeenCalledWith({
      where: { kind: "dungeon", name: { not: null } },
      select: { eveId: true, name: true },
    });
    expect(findDungeons).toHaveBeenCalledWith({
      where: { isDeleted: false },
      select: { dungeonId: true },
    });
  });

  it("is read at request time, not prerendered at build", async () => {
    await GET();
    expect(connection).toHaveBeenCalledTimes(1);
  });

  it("lets a history database failure throw rather than serve no names", async () => {
    findEntities.mockRejectedValue(new Error("history db down"));
    await expect(GET()).rejects.toThrow("history db down");
  });
});
