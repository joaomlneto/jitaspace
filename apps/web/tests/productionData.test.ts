/**
 * @jest-environment node
 */
import { beforeEach, describe, expect, it, jest } from "@jest/globals";

import type * as DataModule from "~/lib/productionData";

type Fn = ReturnType<typeof jest.fn<(args: unknown) => Promise<unknown>>>;
const fn = (): Fn => jest.fn<(args: unknown) => Promise<unknown>>();
const mockPrisma = {
  blueprintProduct: { findMany: fn() },
  blueprintActivity: { findMany: fn() },
  planetSchematicType: { findMany: fn() },
  typeMaterial: { findMany: fn() },
  compressibleType: { findMany: fn() },
  dynamicItemAttributeMapping: { findMany: fn() },
  type: { findMany: fn() },
};
jest.mock("~/lib/db", () => ({ prisma: mockPrisma }));

const { readTypeProduction } =
  require("~/lib/productionData") as typeof DataModule;

// The SDE's own ids and numbers, cut down to a few materials.
const WOLF = 11371;
const WOLF_BLUEPRINT = 11372;
const RIFTER = 587;
const RIFTER_BLUEPRINT = 691;
const TRITANIUM = 34;
const CONSTRUCTION_BLOCKS = 3828;
const TOXIC_METALS = 2400;
const REACTIVE_METALS = 2398;
const DATACORE = 20172;
const INDUSTRY = 3380;

interface Query {
  where: {
    productTypeId?: number | { in: number[] };
    typeId?: { in: number[] };
    activity?: unknown;
  };
}

const material = (materialTypeId: number, quantity: number) => ({
  materialTypeId,
  quantity,
});

const RECIPES: Record<number, Record<string, unknown>> = {
  [WOLF]: {
    productTypeId: WOLF,
    blueprintTypeId: WOLF_BLUEPRINT,
    activity: "manufacturing",
    quantity: 1,
    blueprintActivity: {
      time: 120_000,
      materials: [material(CONSTRUCTION_BLOCKS, 38), material(RIFTER, 1)],
      skills: [{ skillTypeId: INDUSTRY, level: 5 }],
    },
  },
  [RIFTER]: {
    productTypeId: RIFTER,
    blueprintTypeId: RIFTER_BLUEPRINT,
    activity: "manufacturing",
    quantity: 1,
    blueprintActivity: {
      time: 6000,
      materials: [material(TRITANIUM, 32_000)],
      skills: [{ skillTypeId: INDUSTRY, level: 1 }],
    },
  },
};
const INVENTION = {
  blueprintTypeId: RIFTER_BLUEPRINT,
  quantity: 1,
  probability: 0.3,
  blueprintActivity: {
    time: 63_900,
    materials: [material(DATACORE, 2)],
    skills: [],
  },
};
const SCHEMATICS: Record<number, Record<string, unknown>> = {
  [CONSTRUCTION_BLOCKS]: {
    typeId: CONSTRUCTION_BLOCKS,
    quantity: 5,
    planetSchematic: {
      cycleTime: 3600,
      types: [
        { typeId: REACTIVE_METALS, quantity: 40 },
        { typeId: TOXIC_METALS, quantity: 40 },
      ],
    },
  },
};

const pick = <T>(rows: Record<number, T>, ids: number[]) =>
  ids.flatMap((id) => rows[id] ?? []);

beforeEach(() => {
  for (const { findMany } of Object.values(mockPrisma)) {
    findMany.mockReset().mockResolvedValue([]);
  }
  mockPrisma.blueprintProduct.findMany.mockImplementation((args) => {
    const { productTypeId, activity } = (args as Query).where;
    if (activity === "invention") {
      return Promise.resolve(
        productTypeId === WOLF_BLUEPRINT ? [INVENTION] : [],
      );
    }
    return Promise.resolve(
      pick(RECIPES, (productTypeId as { in: number[] }).in),
    );
  });
  mockPrisma.planetSchematicType.findMany.mockImplementation((args) =>
    Promise.resolve(pick(SCHEMATICS, (args as Query).where.typeId?.in ?? [])),
  );
  mockPrisma.type.findMany.mockImplementation((args) =>
    Promise.resolve(
      ((args as Query).where.typeId?.in ?? []).map((typeId) => ({
        typeId,
        name: `Item ${typeId}`,
      })),
    ),
  );
});

const read = (typeId: number, categoryId = 6, isMutated = false) =>
  readTypeProduction({ typeId, categoryId, isMutated });

describe("readTypeProduction", () => {
  it("follows the recipes down to the raw materials, a step at a time", async () => {
    const { recipes, names } = await read(WOLF);

    expect(Object.keys(recipes).map(Number)).toEqual([
      RIFTER,
      CONSTRUCTION_BLOCKS,
      WOLF,
    ]);
    expect(recipes[WOLF]).toEqual({
      method: "manufacturing",
      blueprintTypeId: WOLF_BLUEPRINT,
      time: 120_000,
      quantity: 1,
      inputs: [
        { typeId: CONSTRUCTION_BLOCKS, quantity: 38 },
        { typeId: RIFTER, quantity: 1 },
      ],
      skills: [{ typeId: INDUSTRY, level: 5 }],
    });
    // Planetary schematics are part of the same chain.
    expect(recipes[CONSTRUCTION_BLOCKS]).toMatchObject({
      method: "planetary",
      blueprintTypeId: null,
      quantity: 5,
    });
    // Only the item's own skills are listed on its page.
    expect(recipes[RIFTER]?.skills).toEqual([]);
    expect(names[TRITANIUM]).toBe(`Item ${TRITANIUM}`);
    expect(names[WOLF_BLUEPRINT]).toBe(`Item ${WOLF_BLUEPRINT}`);
  });

  it("only takes blueprints a player can have", async () => {
    await read(WOLF);
    expect(mockPrisma.blueprintProduct.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          blueprintActivity: {
            isDeleted: false,
            blueprint: { isDeleted: false, blueprintType: { published: true } },
          },
        }),
      }),
    );
  });

  it("keeps the first of two blueprints for one item, and knows reactions", async () => {
    const reaction = { ...RECIPES[RIFTER], activity: "reaction" };
    mockPrisma.blueprintProduct.findMany
      .mockResolvedValueOnce([reaction, { ...reaction, blueprintTypeId: 9 }])
      .mockResolvedValue([]);
    const { recipes } = await read(RIFTER);
    expect(recipes[RIFTER]).toMatchObject({
      method: "reaction",
      blueprintTypeId: RIFTER_BLUEPRINT,
    });
  });

  it("finds how the item's blueprint is invented", async () => {
    const invention = {
      sourceTypeId: RIFTER_BLUEPRINT,
      runs: 1,
      probability: 0.3,
      time: 63_900,
      materials: [{ typeId: DATACORE, quantity: 2 }],
      skills: [],
    };
    expect((await read(WOLF)).inventions).toEqual([invention]);

    // And on the blueprint's own page.
    mockPrisma.blueprintActivity.findMany.mockResolvedValue([
      {
        activity: "manufacturing",
        time: 120_000,
        materials: [],
        products: [{ productTypeId: WOLF, quantity: 1, probability: null }],
        skills: [{ skillTypeId: INDUSTRY, level: 5 }],
      },
    ]);
    const blueprint = await read(WOLF_BLUEPRINT, 9);
    expect(blueprint.inventions).toEqual([invention]);
    expect(blueprint.recipes).toEqual({});
    expect(blueprint.activities).toEqual([
      {
        kind: "manufacturing",
        time: 120_000,
        materials: [],
        products: [{ typeId: WOLF, quantity: 1, probability: null }],
        skills: [{ typeId: INDUSTRY, level: 5 }],
      },
    ]);
    expect(blueprint.names[WOLF]).toBe(`Item ${WOLF}`);
  });

  it("lists ores that reprocess into the item, and what was compressed", async () => {
    mockPrisma.typeMaterial.findMany.mockResolvedValue([
      {
        typeId: 1230,
        quantity: 400,
        type: {
          name: "Veldspar",
          portionSize: 100,
          volume: 0.1,
          group: { name: "Veldspar" },
        },
      },
      {
        typeId: 1,
        quantity: 7,
        type: {
          name: "Odd Rock",
          portionSize: null,
          volume: null,
          group: { name: "Rock" },
        },
      },
    ]);
    mockPrisma.compressibleType.findMany.mockResolvedValue([{ typeId: 1230 }]);

    const production = await read(TRITANIUM, 4);
    expect(production.reprocessedFrom).toEqual([
      {
        typeId: 1230,
        groupName: "Veldspar",
        quantity: 400,
        portionSize: 100,
        volume: 0.1,
      },
      {
        typeId: 1,
        groupName: "Rock",
        quantity: 7,
        portionSize: 1,
        volume: null,
      },
    ]);
    expect(production.compressedFrom).toEqual([1230]);
    expect(production.names).toEqual({ 1230: "Veldspar", 1: "Odd Rock" });
  });

  it("reads mutaplasmids for mutated items only", async () => {
    mockPrisma.dynamicItemAttributeMapping.findMany.mockResolvedValue([
      { mutaplasmidTypeId: 47700, applicableTypeId: 526 },
      { mutaplasmidTypeId: 47700, applicableTypeId: 527 },
      { mutaplasmidTypeId: 47701, applicableTypeId: 526 },
    ]);
    expect((await read(526, 7)).mutation).toBeNull();
    expect(
      mockPrisma.dynamicItemAttributeMapping.findMany,
    ).not.toHaveBeenCalled();

    expect((await read(47702, 7, true)).mutation).toEqual({
      sources: [526, 527],
      mutaplasmids: [47700, 47701],
    });

    mockPrisma.dynamicItemAttributeMapping.findMany.mockResolvedValue([]);
    expect((await read(47702, 7, true)).mutation).toBeNull();
  });

  it("names the planets a raw planetary resource is on", async () => {
    const RESOURCE = 2268;
    mockPrisma.type.findMany
      // The extractors, which tie resources to planets.
      .mockResolvedValueOnce([
        {
          attributes: [
            { attributeId: 709, value: RESOURCE },
            { attributeId: 1632, value: 2016 },
          ],
        },
        {
          attributes: [
            { attributeId: 709, value: 2267 },
            { attributeId: 1632, value: 13 },
          ],
        },
      ])
      .mockResolvedValueOnce([
        { typeId: 2016, name: "Planet (Barren)" },
        { typeId: 13, name: "Planet (Gas)" },
      ]);
    const { planets } = await read(RESOURCE, 42);
    expect(planets).toEqual([{ typeId: 2016, name: "Barren" }]);
  });

  it("asks for no names when there is nothing to name", async () => {
    const production = await read(3330, 16);
    expect(production.names).toEqual({});
    expect(mockPrisma.type.findMany).not.toHaveBeenCalled();
  });

  it("lets a query failure escape, so it is never cached", async () => {
    mockPrisma.typeMaterial.findMany.mockRejectedValue(new Error("down"));
    await expect(read(TRITANIUM, 4)).rejects.toThrow("down");
  });
});
