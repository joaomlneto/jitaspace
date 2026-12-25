import { expect, it, jest } from "@jest/globals";

const mockDungeons = jest.fn<() => Promise<object[]>>();
const mockArchetypes = jest.fn<() => Promise<object[]>>();
jest.mock("~/lib/db", () => ({
  prisma: {
    dungeon: { findMany: () => mockDungeons() },
    archetype: { findMany: () => mockArchetypes() },
  },
}));

const dungeon = (dungeonId: number, fields: object = {}) => ({
  dungeonId,
  name: `Dungeon ${dungeonId}`,
  archetypeId: null,
  factionId: null,
  isDeleted: false,
  ...fields,
});

it("names each dungeon's archetype when it has one we know", async () => {
  mockDungeons.mockResolvedValue([
    dungeon(1, { archetypeId: 10, factionId: 500001 }),
    dungeon(2),
    dungeon(3, { archetypeId: 11 }),
    // Known by id alone: something points at it, dungeons.yaml has no entry.
    dungeon(4, { name: "", isDeleted: true }),
  ]);
  mockArchetypes.mockResolvedValue([{ archetypeId: 10, title: "Combat" }]);

  const { readDungeonRefs } = await import("~/lib/missionRefs");
  const refs = await readDungeonRefs([1, 2, 3, 4, 5, null]);

  expect([...refs.values()]).toEqual([
    {
      dungeonId: 1,
      name: "Dungeon 1",
      archetypeId: 10,
      archetypeTitle: "Combat",
      factionId: 500001,
    },
    expect.objectContaining({ dungeonId: 2, archetypeTitle: null }),
    expect.objectContaining({
      dungeonId: 3,
      archetypeId: 11,
      archetypeTitle: null,
    }),
    expect.objectContaining({ dungeonId: 4, name: null, archetypeTitle: null }),
    expect.objectContaining({ dungeonId: 5, name: null, archetypeTitle: null }),
  ]);
});
