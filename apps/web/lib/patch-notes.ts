import type Anthropic from "@anthropic-ai/sdk";
import { cacheLife, cacheTag } from "next/cache";

import type { Db } from "@jitaspace/db";
import { buildsDb } from "@jitaspace/db-builds";

import { readBuildPage } from "~/app/history/build/[build]/data";
import { prisma } from "~/lib/db";
import { isBuildInHistoryScope } from "~/lib/history";
import { writeBuildSummary } from "~/lib/patch-notes-generate";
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
 * The stored summary for one build, or `null` while it has none. Read on every
 * home page view, so a remote entry (as `getLatestChangedBuild` is): a plain
 * one read at request time lives in one instance's memory. Throws on failure;
 * the caller falls back to the generic text.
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

/**
 * The newest `count` builds in the history scope that changed the decoded SDE
 * (the builds the home page's card can show), newest first.
 *
 * Walks the builds newest first, a page at a time, and counts each page's
 * changes per diff over the `Change(diffId)` index, rather than reading the
 * whole history index, which counts every change ever recorded.
 */
export async function recentChangedBuilds(count: number): Promise<number[]> {
  const found: number[] = [];
  let before: number | undefined;
  while (found.length < count) {
    const builds = await buildsDb.build.findMany({
      ...(before === undefined
        ? {}
        : { where: { buildNumber: { lt: before } } }),
      orderBy: { buildNumber: "desc" },
      take: BUILD_PAGE_SIZE,
      select: { buildNumber: true, releasedAt: true, server: true },
    });
    const last = builds.at(-1);
    if (!last) break;
    before = last.buildNumber;

    const inScope = builds
      .filter((b) => isBuildInHistoryScope(b.releasedAt, b.server))
      .map((b) => b.buildNumber);
    const diffs = await buildsDb.buildDiff.findMany({
      where: { toBuild: { in: inScope } },
      select: { id: true, toBuild: true },
    });
    const counts = await buildsDb.change.groupBy({
      by: ["diffId"],
      where: {
        diffId: { in: diffs.map((d) => d.id) },
        collection: { name: { not: { startsWith: "strings:" } } },
      },
      _count: true,
    });
    const changed = new Set(
      counts.filter((c) => c._count > 0).map((c) => c.diffId),
    );
    const changedBuilds = new Set(
      diffs.filter((d) => changed.has(d.id)).map((d) => d.toBuild),
    );
    for (const b of inScope) if (changedBuilds.has(b)) found.push(b);
  }
  return found.slice(0, count);
}

export interface PatchNotesRun {
  /** Builds summarized in this run, newest first. */
  generated: { build: number; summary: string; model: string }[];
  /** Builds that could not be summarized, and why. */
  failed: { build: number; error: string }[];
  /** Builds still without a summary, left for the next run. */
  remaining: number;
}

/**
 * Summarizes the builds among the newest `lookback` that have no summary yet,
 * or only one from an older {@link PATCH_NOTES_PROMPT_VERSION}, at most `limit`
 * of them, newest first, `concurrency` at a time.
 *
 * Change lists and names are read from the history database and from
 * {@link prisma}; summaries are read from and written to `db`. Those are the
 * same database except when a local run writes to a throwaway one.
 *
 * One build failing does not stop the others: it is reported in `failed` and
 * tried again on the next run.
 */
export async function generateMissingBuildSummaries({
  db,
  anthropic,
  lookback,
  limit,
  concurrency = 2,
}: {
  db: Db;
  anthropic: Anthropic;
  lookback: number;
  limit: number;
  concurrency?: number;
}): Promise<PatchNotesRun> {
  const builds = await recentChangedBuilds(lookback);
  // A summary from an older prompt counts as missing, and is rewritten.
  const existing = await db.buildSummary.findMany({
    where: {
      buildNumber: { in: builds },
      promptVersion: { gte: PATCH_NOTES_PROMPT_VERSION },
    },
    select: { buildNumber: true },
  });
  const done = new Set(existing.map((r) => r.buildNumber));
  const missing = builds.filter((b) => !done.has(b));
  const queue = missing.slice(0, limit);

  const generated: PatchNotesRun["generated"] = [];
  const failed: PatchNotesRun["failed"] = [];
  const summarize = async (build: number) => {
    const page = await readBuildPage(build);
    if (!page || page.changes.length === 0) {
      throw new Error("The build has no recorded changes to summarize.");
    }
    const result = await writeBuildSummary(anthropic, patchNotesInput(page));
    const data = {
      summary: result.summary,
      model: result.model,
      promptVersion: PATCH_NOTES_PROMPT_VERSION,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
    };
    await db.buildSummary.upsert({
      where: { buildNumber: build },
      create: { buildNumber: build, ...data },
      update: data,
    });
    return result;
  };

  let next = 0;
  await Promise.all(
    Array.from({ length: Math.max(1, concurrency) }, async () => {
      while (next < queue.length) {
        const build = queue[next++];
        if (build === undefined) break;
        try {
          const { summary, model } = await summarize(build);
          generated.push({ build, summary, model });
        } catch (error) {
          failed.push({
            build,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    }),
  );

  generated.sort((a, b) => b.build - a.build);
  failed.sort((a, b) => b.build - a.build);
  return {
    generated,
    failed,
    remaining: missing.length - generated.length,
  };
}
