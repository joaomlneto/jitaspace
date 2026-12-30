import { prisma } from "~/lib/db";
import { cacheSdeRead } from "~/lib/sdeCache";

const SHIP_CATEGORY_ID = 6;

export interface ScannableShip {
  id: number;
  name: string;
}

/**
 * Every published ship, or `null` when the database has no ship category.
 *
 * Database errors are deliberately uncaught, and `findUnique` tells an absent
 * category from a failed query. See CLAUDE.md → "Never catch a database error
 * inside a `"use cache"` scope".
 */
export async function readShips(): Promise<ScannableShip[] | null> {
  "use cache";
  cacheSdeRead();
  const category = await prisma.category.findUnique({
    select: { groups: { select: { groupId: true } } },
    where: { categoryId: SHIP_CATEGORY_ID },
  });
  if (!category) return null;

  const types = await prisma.type.findMany({
    select: { typeId: true, name: true },
    where: {
      groupId: { in: category.groups.map(({ groupId }) => groupId) },
      published: true,
    },
    orderBy: [{ name: "asc" }],
  });
  return types.map(({ typeId, name }) => ({ id: typeId, name }));
}
