import type Anthropic from "@anthropic-ai/sdk";
import { cacheLife, cacheTag } from "next/cache";

import type { Db } from "@jitaspace/db";
import { buildsDb } from "@jitaspace/db-builds";

import { readBuildPage } from "~/app/history/build/[build]/data";
import { prisma } from "~/lib/db";
import { isBuildInHistoryScope } from "~/lib/history";
import {
  BUILD_PLACEMENT_SELECT,
  buildPlacement,
} from "~/lib/history-build-placement";
import {
  BuildSummaryDeclinedError,
  writeBuildSummary,
} from "~/lib/patch-notes-generate";
import {
  PATCH_NOTES_PROMPT_VERSION,
  patchNotesInput,
} from "~/lib/patch-notes-prompt";

/**
 * Tag on the cached summary reads. `/api/patch-notes/generate` revalidates it
 * after writing one, so a card that already looked for a summary and found
 * none (and cached that) picks it up.
 */
export const PATCH_NOTES_CACHE_TAG = "patch-notes";

/**
 * The stored summary for one build, or `null` while it has none (or the model
 * declined to write one). Read on every home page view, so a remote entry (as
 * `getLatestChangedBuild` is): a plain one read at request time lives in one
 * instance's memory. Also the description of the build's `/history/build/N`
 * page, whose ISR entry inherits the tag, so a new summary marks it stale too.
 *
 * Throws on failure. The home page catches outside this cache scope and falls
 * back to the generic text; the build page lets it fail the render.
 */
export async function getCachedBuildSummary(
  build: number,
): Promise<string | null> {
  "use cache: remote";
  cacheTag(PATCH_NOTES_CACHE_TAG);
  cacheLife("days");

  const row = await prisma.buildSummary.findUnique({
    where: { buildNumber: build },
    select: { summary: true },
  });
  return row?.summary ?? null;
}

/** Builds read from the history database per round trip. */
const BUILD_PAGE_SIZE = 200;

/** Decoded-SDE collections; `strings:*` hold localization text. */
const NOT_STRINGS = { name: { not: { startsWith: "strings:" } } };

/**
 * Of `builds`, those whose diff changed the decoded SDE, counted per diff over
 * the `Change(diffId)` index rather than across the whole history.
 */
async function withSdeChanges(builds: number[]): Promise<Set<number>> {
  if (builds.length === 0) return new Set();
  const diffs = await buildsDb.buildDiff.findMany({
    where: { toBuild: { in: builds } },
    select: { id: true, toBuild: true },
  });
  if (diffs.length === 0) return new Set();
  const counts = await buildsDb.change.groupBy({
    by: ["diffId"],
    where: { diffId: { in: diffs.map((d) => d.id) }, collection: NOT_STRINGS },
    _count: true,
  });
  const changed = new Set(
    counts.filter((c) => c._count > 0).map((c) => c.diffId),
  );
  return new Set(diffs.filter((d) => changed.has(d.id)).map((d) => d.toBuild));
}

export interface BuildsToSummarize {
  /** Builds to summarize in this run, newest first. */
  queue: number[];
  /**
   * Whether the walk reached the oldest build, so that every changed build not
   * in `queue` has a summary from the current prompt.
   */
  historyComplete: boolean;
}

/**
 * Picks the builds a run summarizes: changed builds in the history scope (no
 * Singularity, nothing before 2012) that have no summary from the current
 * {@link PATCH_NOTES_PROMPT_VERSION}, newest first.
 *
 * The newest `lookback` changed builds are fresh, and may take the whole
 * `limit`. Older ones are the backfill: they get whatever the fresh builds
 * leave, and at most `backfillLimit` of it. So a new build is never queued
 * behind the backfill, and the backfill moves forward a few builds a run until
 * the whole history is described.
 *
 * Walks the builds newest first, a page at a time, and stops as soon as the
 * queue is full. A build that already has a summary row (of any prompt
 * version, or a declined one) is known to have changed, so only builds without
 * one have their changes counted: once the history is described, a page costs
 * a query or two plus a count over the diffs of builds that changed nothing.
 */
export async function findBuildsToSummarize({
  db,
  lookback,
  limit,
  backfillLimit,
}: {
  db: Db;
  lookback: number;
  limit: number;
  backfillLimit: number;
}): Promise<BuildsToSummarize> {
  const queue: number[] = [];
  let backfilled = 0;
  let seen = 0; // changed builds walked past, newest first
  let before: number | undefined;

  const full = () =>
    queue.length >= limit || (seen >= lookback && backfilled >= backfillLimit);

  while (!full()) {
    const builds = await buildsDb.build.findMany({
      ...(before === undefined
        ? {}
        : { where: { buildNumber: { lt: before } } }),
      orderBy: { buildNumber: "desc" },
      take: BUILD_PAGE_SIZE,
      select: { buildNumber: true, ...BUILD_PLACEMENT_SELECT },
    });
    const last = builds.at(-1);
    if (!last) return { queue, historyComplete: true };
    before = last.buildNumber;

    const inScope = builds
      .filter((b) => {
        const { releasedAt, server } = buildPlacement(b.deployments);
        return isBuildInHistoryScope(releasedAt, server);
      })
      .map((b) => b.buildNumber);
    const rows = await db.buildSummary.findMany({
      where: { buildNumber: { in: inScope } },
      select: { buildNumber: true, promptVersion: true },
    });
    const version = new Map(rows.map((r) => [r.buildNumber, r.promptVersion]));
    const changed = await withSdeChanges(
      inScope.filter((b) => !version.has(b)),
    );

    let walked = 0;
    for (const build of inScope) {
      if (full()) break;
      walked++;
      const v = version.get(build);
      if (v === undefined && !changed.has(build)) continue;
      const fresh = seen < lookback;
      seen++;
      if (v !== undefined && v >= PATCH_NOTES_PROMPT_VERSION) continue;
      if (fresh) queue.push(build);
      else if (backfilled < backfillLimit) {
        queue.push(build);
        backfilled++;
      }
    }
    if (builds.length < BUILD_PAGE_SIZE) {
      return { queue, historyComplete: walked === inScope.length };
    }
  }
  return { queue, historyComplete: false };
}

export interface PatchNotesRun {
  /** Builds summarized in this run, newest first. */
  generated: { build: number; summary: string; model: string }[];
  /**
   * Builds the model declined to summarize, newest first. Each is stored
   * without a summary, so it is not asked again until the prompt changes.
   */
  declined: { build: number; category: string | null }[];
  /** Builds that could not be summarized, and why; tried again next run. */
  failed: { build: number; error: string }[];
  /** See {@link BuildsToSummarize.historyComplete}. */
  historyComplete: boolean;
}

/**
 * Summarizes the builds {@link findBuildsToSummarize} picks, `concurrency` at a
 * time, and stores each in `db`.
 *
 * Change lists and names are read from the history database and from
 * {@link prisma}; summaries are read from and written to `db`. Those are the
 * same database except when a local run writes to a throwaway one.
 *
 * One build failing does not stop the others: it is reported in `failed` and
 * tried again on the next run. A refusal is not a failure: it is stored as a
 * row without a summary, since asking again would get the same answer.
 */
export async function generateMissingBuildSummaries({
  db,
  anthropic,
  lookback,
  limit,
  backfillLimit,
  concurrency = 2,
}: {
  db: Db;
  anthropic: Anthropic;
  lookback: number;
  limit: number;
  backfillLimit: number;
  concurrency?: number;
}): Promise<PatchNotesRun> {
  const { queue, historyComplete } = await findBuildsToSummarize({
    db,
    lookback,
    limit,
    backfillLimit,
  });

  const generated: PatchNotesRun["generated"] = [];
  const declined: PatchNotesRun["declined"] = [];
  const failed: PatchNotesRun["failed"] = [];
  const store = (
    build: number,
    data: {
      summary: string | null;
      model: string;
      inputTokens: number;
      outputTokens: number;
    },
  ) => {
    const row = { ...data, promptVersion: PATCH_NOTES_PROMPT_VERSION };
    return db.buildSummary.upsert({
      where: { buildNumber: build },
      create: { buildNumber: build, ...row },
      update: row,
    });
  };
  const summarize = async (build: number) => {
    const page = await readBuildPage(build);
    if (!page || page.changes.length === 0) {
      throw new Error("The build has no recorded changes to summarize.");
    }
    try {
      const result = await writeBuildSummary(anthropic, patchNotesInput(page));
      await store(build, result);
      generated.push({ build, summary: result.summary, model: result.model });
    } catch (error) {
      if (!(error instanceof BuildSummaryDeclinedError)) throw error;
      await store(build, { ...error.usage, summary: null });
      declined.push({ build, category: error.category });
    }
  };

  let next = 0;
  await Promise.all(
    Array.from({ length: Math.max(1, concurrency) }, async () => {
      while (next < queue.length) {
        const build = queue[next++];
        if (build === undefined) break;
        try {
          await summarize(build);
        } catch (error) {
          failed.push({
            build,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    }),
  );

  const newestFirst = (a: { build: number }, b: { build: number }) =>
    b.build - a.build;
  generated.sort(newestFirst);
  declined.sort(newestFirst);
  failed.sort(newestFirst);
  return { generated, declined, failed, historyComplete };
}
