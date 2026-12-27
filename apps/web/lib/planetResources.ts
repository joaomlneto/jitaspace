import type { PiPlanet } from "~/components/PlanetaryInteraction/catalog";
import {
  HARVESTER_TYPE_ATTRIBUTE_ID,
  PI_PIN_CATEGORY_ID,
  PLANET_RESTRICTION_ATTRIBUTE_ID,
} from "~/components/PlanetaryInteraction/catalog";
import { prisma } from "~/lib/db";

/** Each planet type with its raw resources, worked out from the extractors. */
export async function readPlanets(): Promise<PiPlanet[]> {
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
