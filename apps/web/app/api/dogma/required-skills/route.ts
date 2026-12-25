import { prisma } from "~/lib/db";
import { REQUIRED_SKILL_ATTRIBUTES } from "~/lib/fleet/skillAttributes";
import { parsePositiveEntityId } from "~/lib/routeParams";
import { cacheSdeRead } from "~/lib/sdeCache";

/**
 * The skills needed to use every one of a set of types, as `{ skillId: level }`
 * with the highest level any of them asks for.
 *
 * `GET /api/dogma/required-skills?types=<id>,<id>,…`
 *
 * Only the skills the types name themselves, which is what the game checks: a
 * skill's own prerequisites matter when training it, not when using a ship.
 */

/** A fit has at most a few dozen distinct types. */
const MAX_TYPES = 255;
const CACHE_OK = "public, max-age=3600, s-maxage=86400";

async function readRequiredSkills(
  typeIds: number[],
): Promise<Record<number, number>> {
  "use cache";
  cacheSdeRead();
  const rows = await prisma.typeAttribute.findMany({
    select: { typeId: true, attributeId: true, value: true },
    where: {
      typeId: { in: typeIds },
      attributeId: { in: REQUIRED_SKILL_ATTRIBUTES.flat() },
      isDeleted: false,
    },
  });
  const values = new Map(
    rows.map((row) => [`${row.typeId}/${row.attributeId}`, row.value]),
  );
  const levels: Record<number, number> = {};
  for (const typeId of typeIds) {
    for (const [skill, level] of REQUIRED_SKILL_ATTRIBUTES) {
      const skillId = values.get(`${typeId}/${skill}`);
      if (!skillId) continue;
      levels[skillId] = Math.max(
        levels[skillId] ?? 0,
        values.get(`${typeId}/${level}`) ?? 1,
      );
    }
  }
  return levels;
}

export async function GET(request: Request): Promise<Response> {
  const raw = new URL(request.url).searchParams.get("types") ?? "";
  const typeIds = raw.split(",").map(parsePositiveEntityId);
  if (typeIds.length > MAX_TYPES || typeIds.includes(null)) {
    return Response.json(
      { error: "types must be a list of type ids." },
      { status: 400 },
    );
  }
  // Sorted and deduplicated, so the same fit is one cache entry.
  const unique = [...new Set(typeIds as number[])].sort((a, b) => a - b);

  // A database failure throws: Next answers 500, uncached, and Sentry records
  // it through `onRequestError`.
  return Response.json(await readRequiredSkills(unique), {
    headers: { "Cache-Control": CACHE_OK },
  });
}
