import { cacheLife } from "next/cache";

import { buildsDb } from "@jitaspace/db-builds";

import type {
  BuildRangeChanges,
  BuildServer,
  EntityNames,
  EntityTimeline,
  HistoryIndex,
  LatestChangedBuild,
} from "~/lib/history";
import {
  isBuildInHistoryScope,
  latestChangedBuild,
  netOp,
} from "~/lib/history";
import {
  BUILD_PLACEMENT_SELECT,
  buildPlacement,
} from "~/lib/history-build-placement";
import { readEntityNames } from "~/lib/history-entity-names";
import { historyTable } from "~/lib/history-sql";

/**
 * Day-cached reads of the change-history data.
 *
 * The underlying queries hit the standalone history database
 * (@jitaspace/db-builds) — {@link getCachedRangeNames} also names a
 * comparison's entities from our main one — and the data only moves when a new
 * EVE client build is processed (rare, via the background jobs), so each result
 * is cached for a day (`cacheLife("days")`). The matching `"use server"`
 * actions in `history-actions.ts` delegate here, so every entry point (the
 * `/history` server component and the React Query client paths) shares one
 * cache entry per key. Plain `"use cache"` entries read at request time are
 * per-instance memory, though, so on Vercel they seldom hit — a hot reader
 * needs `"use cache: remote"` (see {@link getLatestChangedBuild}).
 *
 * Kept in its own module (not the `"use server"` `history-actions.ts`) because a
 * function cannot be both a `"use cache"` entry and a `"use server"` action.
 */

const ymd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/** Cached {@link HistoryIndex} (SDE collections only; localization strings live elsewhere). */
export async function getCachedHistoryIndex(): Promise<HistoryIndex> {
  "use cache";
  cacheLife("days");

  const notStr = { name: { not: { startsWith: "strings:" } } };
  const [builds, collections, grouped, entityGroups, diffs] = await Promise.all(
    [
      buildsDb.build.findMany({
        orderBy: { buildNumber: "asc" },
        select: { buildNumber: true, ...BUILD_PLACEMENT_SELECT },
      }),
      buildsDb.collection.findMany({
        where: notStr,
        select: { id: true, name: true },
      }),
      buildsDb.change.groupBy({
        by: ["diffId", "collectionId"],
        where: { collection: notStr },
        _count: true,
      }),
      // Count entities per kind in the DB rather than fetching every changed
      // entity's id: the client only needs the population size, and shipping the
      // full id lists bloated the index payload (re-transferred on every refresh,
      // since the page fetches it through a server action).
      buildsDb.entity.groupBy({
        by: ["kind"],
        where: { kind: { not: { startsWith: "string:" } } },
        _count: true,
      }),
      buildsDb.buildDiff.findMany({ select: { id: true, toBuild: true } }),
    ],
  );

  const colName = new Map(collections.map((c) => [c.id, c.name]));
  const toBuildOf = new Map(diffs.map((d) => [d.id, d.toBuild]));
  const perBuild = new Map<number, Record<string, number>>();
  for (const g of grouped) {
    const name = colName.get(g.collectionId);
    const toBuild = toBuildOf.get(g.diffId);
    if (!name || toBuild === undefined) continue;
    const m = perBuild.get(toBuild) ?? {};
    // Multiple diffs can target the same build (e.g. connecting an SDE backfill
    // onto the CDN era), so accumulate across them rather than overwrite — same
    // diffId→toBuild collapse as getResourceIndex.
    m[name] = (m[name] ?? 0) + g._count;
    perBuild.set(toBuild, m);
  }

  // Entity populations (per kind) are intentionally NOT narrowed to the build
  // scope floor — these drive the index's "entities with recorded changes"
  // counts and the Kind selector, which describe the whole tracked dataset, not
  // just the windowed build list. (An entity whose only change is the excluded
  // baseline build still counts here, but its timeline renders empty.)
  const entityCountsByType: Record<string, number> = {};
  for (const g of entityGroups) entityCountsByType[g.kind] = g._count;

  // Drop builds out of scope — test-server (Singularity) builds and the pre-2012
  // baseline (build 80313). This filters both the index list and the timeline
  // chart (which reads the same `builds` array); a dropped build's change counts
  // sit in `perBuild` under its `toBuild` but are never read, since only the
  // surviving builds are mapped below.
  const buildsOut = builds
    .map((b) => ({
      buildNumber: b.buildNumber,
      ...buildPlacement(b.deployments),
    }))
    .filter((b) => isBuildInHistoryScope(b.releasedAt, b.server))
    .map((b) => {
      const byCollection = perBuild.get(b.buildNumber) ?? {};
      const changeCount = Object.values(byCollection).reduce(
        (a, c) => a + c,
        0,
      );
      return {
        build: b.buildNumber,
        date: ymd(b.releasedAt),
        changeCount,
        ...(changeCount ? { byCollection } : {}),
      };
    });

  return {
    generatedAt: new Date().toISOString(),
    collections: collections.map((c) => c.name),
    entityTypes: Object.keys(entityCountsByType),
    builds: buildsOut,
    entityCountsByType,
  };
}

/**
 * The newest build with recorded changes — the "latest patch notes" the home
 * page banner links to. `null` when nothing has been recorded yet.
 *
 * A `"use cache: remote"` entry, not a plain `"use cache"` one. The home page
 * reads this at request time (behind `connection()`), and a plain entry read at
 * request time lives in the serving instance's memory — on Vercel that almost
 * never survives to the next request. So the day-cached index below was rebuilt,
 * full scans of `Change` and `Entity` included, on ~every home page view (and
 * every per-minute uptime check): ~2,800 times a day against the CockroachDB
 * cluster whose Request Unit budget the main database shares. The remote entry
 * lives in Vercel's Runtime Cache, shared across instances.
 *
 * Only the small derived summary is stored remotely (Runtime Cache caps an entry
 * at 2 MB, which the full index is not guaranteed to fit). A miss still folds
 * {@link getCachedHistoryIndex}, so the banner and `/history` agree.
 */
export async function getLatestChangedBuild(): Promise<LatestChangedBuild | null> {
  "use cache: remote";
  cacheLife("days");

  return latestChangedBuild(await getCachedHistoryIndex());
}

/**
 * The one-sentence summary of what `build` changed, as the history database's
 * writer records it on the build's incoming diff (`BuildDiff.summary`): EVE
 * HTML, with `showinfo:` links. `null` while it has none — the diff is still
 * being recorded, or predates summaries and hasn't been backfilled.
 *
 * Read by the home page's patch-notes card and as the description of
 * `/history/build/N`. A remote entry for the same reason as
 * {@link getLatestChangedBuild}: the home page reads it at request time.
 *
 * A summary, once written, stays, so it is kept for days. A missing one is
 * looked for again within the hour, so a new build's card picks its summary up
 * soon after the writer finishes the diff, and an old build's page picks up a
 * backfilled one.
 *
 * Throws on failure. The home page catches outside this cache scope; the build
 * page lets it fail the render, since that page is ISR and would store a caught
 * failure.
 */
export async function getCachedBuildSummary(
  build: number,
): Promise<string | null> {
  "use cache: remote";

  const diff = await buildsDb.buildDiff.findUnique({
    where: { toBuild: build },
    select: { summary: true },
  });
  const summary = diff?.summary?.trim() ? diff.summary : null;
  cacheLife(summary ? "days" : "hours");
  return summary;
}

/**
 * Every diff, build and resource-file diff, compact: the axis each entity's
 * timeline is placed on ({@link getCachedEntityTimeline}). The same for every
 * entity, and three whole-table reads (a `FileChange` group-by among them), so
 * it is read once and shared rather than once per timeline.
 *
 * A `"use cache: remote"` entry, like {@link getLatestChangedBuild}: the item
 * page reads timelines at request time, where a plain entry would live in one
 * instance's memory and seldom be hit again. A few thousand tuples, well under
 * the Runtime Cache's 2 MB entry cap. Dates travel as ISO strings.
 */
export async function getCachedBuildAxis(): Promise<{
  /** `[diffId, fromBuild, toBuild]` */
  diffs: [number, number | null, number][];
  /** `[buildNumber, releasedAt (ISO), server]`, as `buildPlacement` places it. */
  builds: [number, string | null, BuildServer][];
  /**
   * Diffs that carry resource-file changes: they came from the resource server
   * (CDN); diffs with none are SDE-backfill diffs (the SDE produces no res
   * files). This presence/absence is the only provenance signal — there is no
   * explicit source field.
   */
  resfileDiffIds: number[];
}> {
  "use cache: remote";
  cacheLife("days");

  const [diffs, builds, resfileDiffs] = await Promise.all([
    buildsDb.buildDiff.findMany({
      select: { id: true, fromBuild: true, toBuild: true },
    }),
    buildsDb.build.findMany({
      select: { buildNumber: true, ...BUILD_PLACEMENT_SELECT },
    }),
    buildsDb.fileChange.groupBy({ by: ["diffId"], _count: true }),
  ]);
  return {
    diffs: diffs.map((d) => [d.id, d.fromBuild, d.toBuild]),
    builds: builds.map((b) => {
      const { releasedAt, server } = buildPlacement(b.deployments);
      return [b.buildNumber, releasedAt?.toISOString() ?? null, server];
    }),
    resfileDiffIds: resfileDiffs.map((g) => g.diffId),
  };
}

/**
 * Cached per-entity {@link EntityTimeline} for any kind ("type", "skin", …).
 *
 * Cached per `(entityType, entityId)` — `"use cache"` keys on the arguments — so
 * each entity's timeline is read from the history DB at most once per day,
 * shared across the standalone history pages and the embedded History tabs.
 * "Not found" resolves to `null` so callers can render an empty state.
 */
export async function getCachedEntityTimeline(
  entityType: string,
  entityId: number,
): Promise<EntityTimeline | null> {
  "use cache";
  // Read only while a history page or tab renders on the server
  // (`~/lib/history-entity-page`), never by a client-invoked action; the
  // entries still expire, so a crawler walking every entity's page leaves a
  // bounded cache footprint.
  cacheLife("days");

  if (!Number.isInteger(entityId)) return null;

  const rows = await buildsDb.change.findMany({
    where: { entity: { kind: entityType, eveId: entityId } },
    select: {
      op: true,
      data: true,
      diffId: true,
      collection: { select: { name: true } },
    },
    orderBy: { diff: { toBuild: "asc" } },
  });
  if (rows.length === 0) return null;

  // Resolve the build axis via lookups instead of the change→diff→to→Build
  // relation chain. Each hop can dangle while the shared eve-builds DB is
  // mid-migration (a missing BuildDiff, or a BuildDiff whose toBuild has no
  // Build row), and traversing a null relation crashed the timeline. A change
  // whose diff is gone can't be placed on the axis (skip it); a missing Build
  // row yields a null date.
  const axis = await getCachedBuildAxis();
  const toBuildOf = new Map(axis.diffs.map(([id, , to]) => [id, to]));
  const fromBuildOf = new Map(axis.diffs.map(([id, from]) => [id, from]));
  const releasedAtOf = new Map(
    axis.builds.map(([build, releasedAt]) => [
      build,
      releasedAt === null ? null : new Date(releasedAt),
    ]),
  );
  const serverOf = new Map(
    axis.builds.map(([build, , server]) => [build, server]),
  );
  const resfileDiffIds = new Set(axis.resfileDiffIds);

  const events = rows.flatMap((r) => {
    const build = toBuildOf.get(r.diffId);
    if (build === undefined) return [];
    const releasedAt = releasedAtOf.get(build) ?? null;
    const server = serverOf.get(build) ?? null;
    // Drop events on out-of-scope builds — test-server (Singularity) builds and
    // pre-scope-floor builds (build 80313, the pre-2012 baseline) — so timelines
    // show only real Tranquility/SDE releases, consistent with the index.
    if (!isBuildInHistoryScope(releasedAt, server)) return [];
    return [
      {
        build,
        date: ymd(releasedAt),
        collection: r.collection.name,
        fromBuild: fromBuildOf.get(r.diffId) ?? null,
        server,
        provenance: resfileDiffIds.has(r.diffId)
          ? ("resource-server" as const)
          : ("sde" as const),
        v: 1 as const,
        kind: r.op,
        ...(r.op === "modified" ? { fields: r.data } : { values: r.data }),
      },
    ];
  }) as EntityTimeline["events"];
  // Every recorded change fell on an out-of-scope build ⇒ treat as "not found"
  // so the page renders its empty state (matching the no-rows case above).
  if (events.length === 0) return null;

  return { entityType, entityId, events };
}

/**
 * Cached net {@link BuildRangeChanges} between two builds.
 *
 * A fixed `(from, to)` pair is immutable — the diffs between two past builds
 * never change (new builds only add future diffs) — so this is cached with the
 * longest profile (`cacheLife("max")`, effectively forever), keyed on the pair.
 *
 * The heavy lifting is done in the DB. A wide range (e.g. builds years apart)
 * spans hundreds of thousands of Change rows; fetching them all and folding in
 * JS timed out. Instead a single grouped query returns just one row per changed
 * `(entity, collection)` — the op at the earliest and latest in-scope build in
 * the range — which {@link netOp} folds to a net op. Out-of-scope intermediate
 * builds (Singularity-only builds / the pre-2012 baseline) are left out by
 * passing the in-scope builds from {@link getCachedBuildAxis}, so the rule is
 * {@link isBuildInHistoryScope} itself rather than a SQL copy of it. The id is
 * coerced because CockroachDB returns INT8 as a string.
 *
 * One thing can still change a past pair's answer: a Singularity build
 * promoted to Tranquility enters the scope. That only matters for a pair
 * ending at the promoted build itself (a later Tranquility build cannot exist
 * before the promotion), which answered `null` before it.
 *
 * Returns `null` for invalid input (a missing or out-of-scope endpoint, or
 * `from >= to`); an empty `changes` list means nothing changed between them.
 */
export async function getCachedBuildRangeChanges(
  from: number,
  to: number,
): Promise<BuildRangeChanges | null> {
  "use cache";
  cacheLife("max");

  if (!Number.isInteger(from) || !Number.isInteger(to) || from >= to)
    return null;

  // Scope comes from the build axis's placements (`buildPlacement`), the same
  // rule the index and timelines apply, rather than being re-derived in SQL.
  const axis = await getCachedBuildAxis();
  const placementOf = new Map(
    axis.builds.map(([build, releasedAt, server]) => [
      build,
      { releasedAt, server },
    ]),
  );
  const inScope = (build: number) => {
    const p = placementOf.get(build);
    return p !== undefined && isBuildInHistoryScope(p.releasedAt, p.server);
  };
  if (!inScope(from) || !inScope(to)) return null;
  const fromB = placementOf.get(from);
  const toB = placementOf.get(to);
  // The in-scope builds the range's diffs may lead to.
  const scoped = axis.builds
    .map(([build]) => build)
    .filter((b) => b > from && b <= to && inScope(b));

  const rows = await buildsDb.$queryRaw<
    {
      entityType: string;
      entityId: number | bigint | string;
      collection: string;
      firstOp: string;
      lastOp: string;
    }[]
  >`
    SELECT
      e."kind"   AS "entityType",
      e."eveId"  AS "entityId",
      col."name" AS "collection",
      (array_agg(c."op"::text ORDER BY d."toBuild" ASC))[1]  AS "firstOp",
      (array_agg(c."op"::text ORDER BY d."toBuild" DESC))[1] AS "lastOp"
    FROM ${historyTable("Change")} c
    JOIN ${historyTable("BuildDiff")} d ON d."id" = c."diffId"
    JOIN ${historyTable("Entity")} e ON e."id" = c."entityId"
    JOIN ${historyTable("Collection")} col ON col."id" = c."collectionId"
    WHERE d."toBuild" > ${from}
      AND d."toBuild" <= ${to}
      AND d."toBuild" = ANY(${scoped}::INT8[])
      AND col."name" NOT LIKE 'strings:%'
    GROUP BY e."kind", e."eveId", col."name"
  `;

  const changes = rows.flatMap((r) => {
    const kind = netOp([
      r.firstOp as "added" | "modified" | "removed",
      r.lastOp as "added" | "modified" | "removed",
    ]);
    if (!kind) return []; // transient (added and removed within the range)
    return [
      {
        entityId: Number(r.entityId),
        entityType: r.entityType,
        collection: r.collection,
        v: 1 as const,
        kind,
        ...(kind === "modified" ? { fields: {} } : {}),
      },
    ];
  }) as BuildRangeChanges["changes"];

  return {
    from,
    to,
    fromDate: fromB?.releasedAt?.slice(0, 10) ?? null,
    toDate: toB?.releasedAt?.slice(0, 10) ?? null,
    changes,
  };
}

/**
 * Names of the entities in the {@link getCachedBuildRangeChanges} comparison
 * of `(from, to)` ({@link readEntityNames}); one newer than the ingested SDE is
 * named as of `to`.
 *
 * An entry of their own: the range's is `cacheLife("max")`, and names change
 * when the SDE is re-ingested, so a name baked in there would be frozen for
 * good. Keyed on the pair like the range, so the key stays small however wide
 * the range is; the range read here is the one the caller has just read, so a
 * miss costs the names query alone — unless that range is too large for the
 * cache to keep, when it is aggregated again, at most once a day, since this
 * small entry is kept.
 *
 * Throws on failure, like the range read; the caller degrades, so nothing wrong
 * is cached.
 */
export async function getCachedRangeNames(
  from: number,
  to: number,
): Promise<EntityNames> {
  "use cache";
  cacheLife("days");

  const range = await getCachedBuildRangeChanges(from, to);
  return range ? readEntityNames(range.changes, to) : {};
}
