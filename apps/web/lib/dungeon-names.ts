import { cacheLife, cacheTag } from "next/cache";

import { buildsDb } from "@jitaspace/db-builds";

import { prisma } from "~/lib/db";
import { SDE_CACHE_TAG } from "~/lib/sdeCache";

/**
 * The names the build-history database stores (`Entity.name`) for the dungeons
 * dungeons.yaml does not describe, by dungeon id. The mission pockets it only
 * refers to by id are named in the game client, and jovespace reads those names
 * into the history database with each new Tranquility build. ~1,600 short
 * names.
 *
 * Not SDE data, so it keeps its own `cacheLife` rather than `cacheSdeRead()`;
 * the `sde` tag refreshes which dungeons the SDE leaves unnamed. Throws on
 * failure.
 *
 * Served to the dungeon pages by `/api/history/dungeon-names`, never read while
 * they render: a page cached whole must not depend on the history database (see
 * apps/web/CLAUDE.md).
 */
export async function readStoredDungeonNames(): Promise<
  Record<number, string>
> {
  "use cache";
  cacheLife("days");
  cacheTag(SDE_CACHE_TAG);
  const [stored, described] = await Promise.all([
    buildsDb.entity.findMany({
      where: { kind: "dungeon", name: { not: null } },
      select: { eveId: true, name: true },
    }),
    prisma.dungeon.findMany({
      where: { isDeleted: false },
      select: { dungeonId: true },
    }),
  ]);
  const named = new Set(described.map((d) => d.dungeonId));
  return Object.fromEntries(
    stored.flatMap(({ eveId, name }) =>
      name && !named.has(eveId) ? [[eveId, name]] : [],
    ),
  );
}
