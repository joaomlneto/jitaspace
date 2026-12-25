import { connection } from "next/server";

import { readStoredDungeonNames } from "~/lib/dungeon-names";

/**
 * In-game names of the dungeons the SDE refers to only by id, as JSON keyed by
 * dungeon id. `/dungeons` and those dungeons' own pages fetch it
 * (`useStoredDungeonNames`) rather than read the build-history database while
 * they render, so an outage of it only leaves them unnamed.
 */

const CACHE_OK =
  "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400";

export async function GET(): Promise<Response> {
  // Request-time: argument-free, this would otherwise be prerendered at build,
  // against the empty history database CI has.
  await connection();
  // A database failure throws: Next answers 500, uncached, and Sentry records
  // it through `onRequestError`.
  return Response.json(await readStoredDungeonNames(), {
    headers: { "Cache-Control": CACHE_OK },
  });
}
