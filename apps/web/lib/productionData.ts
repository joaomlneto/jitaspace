import type {
  BlueprintActivity,
  Invention,
  ProductionRecipe,
  ReprocessingSource,
  TypeProduction,
} from "~/lib/production";
import { prisma } from "~/lib/db";
import { readPlanets } from "~/lib/planetResources";

/** The inventory category of ore, ice and moon ore. */
const ASTEROID_CATEGORY_ID = 25;
/**
 * The group of reaction products. Only its "Unrefined" ones reprocess into
 * anything: the output of an alchemy reaction.
 */
const INTERMEDIATE_MATERIALS_GROUP_ID = 428;
/** The inventory category of raw planetary resources. */
const PLANETARY_RESOURCES_CATEGORY_ID = 42;

const AMOUNTS = {
  materials: {
    where: { isDeleted: false },
    select: { materialTypeId: true, quantity: true },
    orderBy: { quantity: "desc" },
  },
  skills: {
    where: { isDeleted: false },
    select: { skillTypeId: true, level: true },
    orderBy: { skillTypeId: "asc" },
  },
} as const;

const toMaterials = (
  rows: readonly { materialTypeId: number; quantity: number }[],
) =>
  rows.map(({ materialTypeId, quantity }) => ({
    typeId: materialTypeId,
    quantity,
  }));
const toSkills = (rows: readonly { skillTypeId: number; level: number }[]) =>
  rows.map(({ skillTypeId, level }) => ({ typeId: skillTypeId, level }));

/**
 * Blueprints a player can have. The SDE keeps hundreds of unpublished ones,
 * for items that were never released or can no longer be built.
 */
const USABLE_BLUEPRINT = {
  isDeleted: false,
  blueprint: { isDeleted: false, blueprintType: { published: true } },
} as const;

/** The recipes that make any of the given items, keyed by what they make. */
async function readRecipesFor(
  typeIds: number[],
): Promise<Map<number, ProductionRecipe>> {
  const [blueprints, schematics] = await Promise.all([
    prisma.blueprintProduct.findMany({
      where: {
        productTypeId: { in: typeIds },
        activity: { in: ["manufacturing", "reaction"] },
        isDeleted: false,
        blueprintActivity: USABLE_BLUEPRINT,
      },
      select: {
        productTypeId: true,
        blueprintTypeId: true,
        activity: true,
        quantity: true,
        blueprintActivity: { select: { time: true, ...AMOUNTS } },
      },
      orderBy: { blueprintTypeId: "asc" },
    }),
    prisma.planetSchematicType.findMany({
      where: {
        typeId: { in: typeIds },
        isInput: false,
        isDeleted: false,
        planetSchematic: { isDeleted: false },
      },
      select: {
        typeId: true,
        quantity: true,
        planetSchematic: {
          select: {
            cycleTime: true,
            types: {
              where: { isInput: true, isDeleted: false },
              select: { typeId: true, quantity: true },
              orderBy: { typeId: "asc" },
            },
          },
        },
      },
    }),
  ]);

  const recipes = new Map<number, ProductionRecipe>();
  for (const row of blueprints) {
    // One usable blueprint makes each item; were there two, the older wins.
    if (recipes.has(row.productTypeId)) continue;
    recipes.set(row.productTypeId, {
      method: row.activity === "reaction" ? "reaction" : "manufacturing",
      blueprintTypeId: row.blueprintTypeId,
      time: row.blueprintActivity.time,
      quantity: row.quantity,
      inputs: toMaterials(row.blueprintActivity.materials),
      skills: toSkills(row.blueprintActivity.skills),
    });
  }
  for (const { typeId, quantity, planetSchematic } of schematics) {
    recipes.set(typeId, {
      method: "planetary",
      blueprintTypeId: null,
      time: planetSchematic.cycleTime,
      quantity,
      inputs: planetSchematic.types,
      skills: [],
    });
  }
  return recipes;
}

/**
 * The item's recipe and, step by step, those of everything it is made from.
 * One pair of queries per step: a ship has one, a titan ten.
 */
async function readRecipes(
  typeId: number,
): Promise<Record<number, ProductionRecipe>> {
  const recipes: Record<number, ProductionRecipe> = {};
  const seen = new Set([typeId]);
  let step = [typeId];
  while (step.length > 0) {
    const found = await readRecipesFor(step);
    step = [];
    for (const [id, recipe] of found) {
      // The page lists the item's own skills only.
      recipes[id] = id === typeId ? recipe : { ...recipe, skills: [] };
      for (const input of recipe.inputs) {
        if (seen.has(input.typeId)) continue;
        seen.add(input.typeId);
        step.push(input.typeId);
      }
    }
  }
  return recipes;
}

/** What can be done with the item, when it is a blueprint, formula or relic. */
async function readActivities(typeId: number): Promise<BlueprintActivity[]> {
  const rows = await prisma.blueprintActivity.findMany({
    where: {
      blueprintTypeId: typeId,
      isDeleted: false,
      blueprint: { isDeleted: false },
    },
    select: {
      activity: true,
      time: true,
      ...AMOUNTS,
      products: {
        where: { isDeleted: false },
        select: { productTypeId: true, quantity: true, probability: true },
        orderBy: { productTypeId: "asc" },
      },
    },
  });
  return rows.map(({ activity, time, materials, products, skills }) => ({
    kind: activity,
    time,
    materials: toMaterials(materials),
    products: products.map(({ productTypeId, quantity, probability }) => ({
      typeId: productTypeId,
      quantity,
      probability,
    })),
    skills: toSkills(skills),
  }));
}

/** Every blueprint or relic a blueprint can be invented from. */
async function readInventions(blueprintTypeId: number): Promise<Invention[]> {
  const rows = await prisma.blueprintProduct.findMany({
    where: {
      productTypeId: blueprintTypeId,
      activity: "invention",
      isDeleted: false,
      blueprintActivity: USABLE_BLUEPRINT,
    },
    select: {
      blueprintTypeId: true,
      quantity: true,
      probability: true,
      blueprintActivity: { select: { time: true, ...AMOUNTS } },
    },
    orderBy: { probability: "desc" },
  });
  return rows.map((row) => ({
    sourceTypeId: row.blueprintTypeId,
    runs: row.quantity,
    probability: row.probability,
    time: row.blueprintActivity.time,
    materials: toMaterials(row.blueprintActivity.materials),
    skills: toSkills(row.blueprintActivity.skills),
  }));
}

/**
 * The ores, ices and alchemy products that reprocess into the item. Nearly
 * every module and ship reprocesses into minerals too, but nobody makes
 * Tritanium that way, so those are left out; so are the compressed ores, which
 * yield what the ore they are made from does.
 */
async function readReprocessingSources(
  typeId: number,
): Promise<(ReprocessingSource & { name: string })[]> {
  const rows = await prisma.typeMaterial.findMany({
    where: {
      materialTypeId: typeId,
      isDeleted: false,
      type: {
        published: true,
        isDeleted: false,
        group: {
          OR: [
            { categoryId: ASTEROID_CATEGORY_ID },
            { groupId: INTERMEDIATE_MATERIALS_GROUP_ID },
          ],
        },
        NOT: [
          { name: { startsWith: "Compressed " } },
          { name: { startsWith: "Batch Compressed " } },
        ],
      },
    },
    select: {
      typeId: true,
      quantity: true,
      type: {
        select: {
          name: true,
          portionSize: true,
          volume: true,
          group: { select: { name: true } },
        },
      },
    },
    orderBy: { typeId: "asc" },
  });
  return rows.map(({ typeId: sourceTypeId, quantity, type }) => ({
    typeId: sourceTypeId,
    name: type.name,
    groupName: type.group.name,
    quantity,
    portionSize: type.portionSize ?? 1,
    volume: type.volume,
  }));
}

async function readMutation(
  typeId: number,
): Promise<TypeProduction["mutation"]> {
  const rows = await prisma.dynamicItemAttributeMapping.findMany({
    where: {
      resultingTypeId: typeId,
      isDeleted: false,
      mutaplasmid: { isDeleted: false },
    },
    select: { mutaplasmidTypeId: true, applicableTypeId: true },
  });
  if (rows.length === 0) return null;
  return {
    sources: [...new Set(rows.map((row) => row.applicableTypeId))],
    mutaplasmids: [...new Set(rows.map((row) => row.mutaplasmidTypeId))],
  };
}

/** What decides which reads an item needs. */
export interface ProducedType {
  typeId: number;
  categoryId: number;
  /** Whether a mutaplasmid makes it. */
  isMutated: boolean;
}

/** Every way the game data says an item comes about; see {@link TypeProduction}. */
export async function readTypeProduction({
  typeId,
  categoryId,
  isMutated,
}: ProducedType): Promise<TypeProduction> {
  const [recipes, activities, reprocessing, compressed, mutation, planets] =
    await Promise.all([
      readRecipes(typeId),
      readActivities(typeId),
      readReprocessingSources(typeId),
      prisma.compressibleType.findMany({
        where: { compressedTypeId: typeId, isDeleted: false },
        select: { typeId: true },
        orderBy: { typeId: "asc" },
      }),
      isMutated ? readMutation(typeId) : null,
      categoryId === PLANETARY_RESOURCES_CATEGORY_ID ? readPlanets() : [],
    ]);
  const blueprintTypeId =
    recipes[typeId]?.blueprintTypeId ?? (activities.length > 0 ? typeId : null);
  const inventions =
    blueprintTypeId === null ? [] : await readInventions(blueprintTypeId);

  const production = {
    recipes,
    activities,
    inventions,
    reprocessedFrom: reprocessing.map(({ name: _name, ...source }) => source),
    compressedFrom: compressed.map((row) => row.typeId),
    mutation,
    planets: planets
      .filter((planet) => planet.resourceTypeIds.includes(typeId))
      .map(({ typeId: planetTypeId, name }) => ({
        typeId: planetTypeId,
        name,
      })),
  };

  const ids = new Set(blueprintTypeId === null ? [] : [blueprintTypeId]);
  const addAll = (items: readonly { typeId: number }[]) => {
    for (const item of items) ids.add(item.typeId);
  };
  for (const [id, recipe] of Object.entries(recipes)) {
    ids.add(Number(id));
    addAll(recipe.inputs);
    addAll(recipe.skills);
  }
  for (const activity of activities) {
    addAll(activity.materials);
    addAll(activity.products);
    addAll(activity.skills);
  }
  for (const invention of inventions) {
    ids.add(invention.sourceTypeId);
    addAll(invention.materials);
    addAll(invention.skills);
  }
  for (const id of [
    ...production.compressedFrom,
    ...(mutation?.sources ?? []),
    ...(mutation?.mutaplasmids ?? []),
  ]) {
    ids.add(id);
  }

  const types =
    ids.size === 0
      ? []
      : await prisma.type.findMany({
          where: { typeId: { in: [...ids] } },
          select: { typeId: true, name: true },
        });
  return {
    ...production,
    names: Object.fromEntries([
      ...types.map((type) => [type.typeId, type.name]),
      ...reprocessing.map((source) => [source.typeId, source.name]),
    ]) as Record<number, string>,
  };
}
