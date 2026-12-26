import type {
  PiCatalog,
  PiPlanet,
  PiSchematic,
} from "~/components/PlanetaryInteraction/catalog";
import {
  commodityTiers,
  HARVESTER_TYPE_ATTRIBUTE_ID,
  PI_PIN_CATEGORY_ID,
  PLANET_RESTRICTION_ATTRIBUTE_ID,
} from "~/components/PlanetaryInteraction/catalog";
import { prisma } from "~/lib/db";
import { cacheSdeRead } from "~/lib/sdeCache";

/** Each planet type with its raw resources, worked out from the extractors. */
async function readPlanets(): Promise<PiPlanet[]> {
  const extractors = await prisma.type.findMany({
    where: {
      group: { categoryId: PI_PIN_CATEGORY_ID },
      isDeleted: false,
      attributes: {
        some: { attributeId: HARVESTER_TYPE_ATTRIBUTE_ID, isDeleted: false },
      },
    },
    select: {
      attributes: {
        where: {
          attributeId: {
            in: [HARVESTER_TYPE_ATTRIBUTE_ID, PLANET_RESTRICTION_ATTRIBUTE_ID],
          },
          isDeleted: false,
        },
        select: { attributeId: true, value: true },
      },
    },
    orderBy: { typeId: "asc" },
  });

  const resources = new Map<number, Set<number>>();
  for (const { attributes } of extractors) {
    const valueOf = (attributeId: number) =>
      attributes.find((attribute) => attribute.attributeId === attributeId)
        ?.value;
    const planetTypeId = valueOf(PLANET_RESTRICTION_ATTRIBUTE_ID);
    const resourceTypeId = valueOf(HARVESTER_TYPE_ATTRIBUTE_ID);
    if (!planetTypeId || !resourceTypeId) continue;
    const ofPlanet = resources.get(planetTypeId) ?? new Set();
    ofPlanet.add(resourceTypeId);
    resources.set(planetTypeId, ofPlanet);
  }

  const planets = await prisma.type.findMany({
    where: { typeId: { in: [...resources.keys()] } },
    select: { typeId: true, name: true },
    orderBy: { name: "asc" },
  });
  return planets.map(({ typeId, name }) => ({
    typeId,
    // "Planet (Barren)" in the SDE.
    name: /^Planet \((.+)\)$/.exec(name)?.[1] ?? name,
    resourceTypeIds: [...(resources.get(typeId) ?? [])],
  }));
}

/**
 * Every schematic, the planets the raw resources come from, and the name and
 * group of every commodity and pin type, for the static PI pages.
 *
 * Argument-free, so the build prerenders it into the pages' HTML; SDE-only, so
 * it is kept until the next ingest. Deliberately uncaught: see CLAUDE.md →
 * "Never catch a database error inside a `"use cache"` scope".
 */
export async function readPiCatalog(): Promise<PiCatalog> {
  "use cache";
  cacheSdeRead();

  const rows = await prisma.planetSchematic.findMany({
    where: { isDeleted: false },
    select: {
      planetSchematicId: true,
      name: true,
      cycleTime: true,
      types: {
        where: { isDeleted: false },
        select: { typeId: true, isInput: true, quantity: true },
        orderBy: { typeId: "asc" },
      },
      pins: {
        where: { isDeleted: false },
        select: { pinTypeId: true },
        orderBy: { pinTypeId: "asc" },
      },
    },
    orderBy: { name: "asc" },
  });

  const schematics: PiSchematic[] = rows.map((row) => {
    const output = row.types.find((type) => !type.isInput);
    return {
      schematicId: row.planetSchematicId,
      name: row.name,
      cycleTime: row.cycleTime,
      inputs: row.types
        .filter((type) => type.isInput)
        .map(({ typeId, quantity }) => ({ typeId, quantity })),
      output: output
        ? { typeId: output.typeId, quantity: output.quantity }
        : null,
      pinTypeIds: row.pins.map((pin) => pin.pinTypeId),
    };
  });

  const commodityIds = [
    ...new Set(rows.flatMap((row) => row.types.map((type) => type.typeId))),
  ];
  const types = await prisma.type.findMany({
    where: {
      OR: [
        { typeId: { in: commodityIds } },
        { group: { categoryId: PI_PIN_CATEGORY_ID }, published: true },
      ],
    },
    select: {
      typeId: true,
      name: true,
      groupId: true,
      group: { select: { name: true } },
    },
  });

  const planets = await readPlanets();
  const tiers = commodityTiers(schematics);
  return {
    planets,
    schematics,
    types: Object.fromEntries(
      types.map((type) => [
        type.typeId,
        {
          typeId: type.typeId,
          name: type.name,
          groupId: type.groupId,
          groupName: type.group.name,
          tier: tiers.get(type.typeId) ?? null,
        },
      ]),
    ),
  };
}
