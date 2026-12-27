import type {
  AnnouncedBuild,
  BuildChangeSummary,
  DiscordMessage,
  NotifyResult,
} from "@jitaspace/discord";
import { deliveredNowhere, newBuildMessage } from "@jitaspace/discord";

import { defineJob, NonRetriableError } from "../../core";
import { notifyDiscord } from "../../discord";
import { env } from "../../env";
import { DEFAULT_SITE_URL } from "../../helpers/postWebAppRevalidation";
import { JITASPACE_USER_AGENT } from "../../helpers/refResolution";
import { getRedis } from "../../kv";

/**
 * Posts each new EVE client build to the channels subscribed to `new-build`.
 *
 * The build history lives in a database this package cannot reach (only the
 * web app has `EVE_BUILDS_DATABASE_URL`), so the job reads the web app's
 * public build-history API instead: `GET /api/history` for the newest build
 * each server has run, and `GET /api/history/diff/{build}` for the diffs into
 * a build (with their added/modified/removed counts). Both are CDN-cached for
 * five minutes; the upstream monitor that fills the history polls CCP every
 * fifteen.
 *
 * Only Tranquility builds are announced: the history pages hide Singularity
 * (test server) builds, so a link to one would be a 404. A build CCP tested on
 * Singularity first is announced when it reaches Tranquility.
 *
 * A build appears in the history a few minutes before the sentence summing it
 * up is written, so a run waits up to {@link SUMMARY_WAIT_MS} for that.
 */

/** The server whose builds are announced. */
export const ANNOUNCED_SERVER = "tranquility";

/** The last build announced (or, on the first run, seen). Never expires. */
export const NEW_BUILD_LAST_ANNOUNCED_KEY = "discord:new-build:last-announced";

/** Held while a run posts a build, so a parallel or retried run skips it. */
export const newBuildClaimKey = (build: number) =>
  `discord:new-build:claim:${build}`;

/** Long enough to outlast any run; short enough that a crash only delays. */
const CLAIM_SECONDS = 60 * 60;

/**
 * How many builds a run walks back through when several arrived since the
 * last announcement (each is one request). Older ones are not listed.
 */
export const MAX_BUILDS_PER_ANNOUNCEMENT = 20;

/** How long after a build is recorded to hold its post for its summary. */
export const SUMMARY_WAIT_MS = 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// The web app's API (`apps/web/lib/history-meta.ts`, `history-diff.ts`)
// ---------------------------------------------------------------------------

export interface HistoryApiMeta {
  servers: {
    server: string;
    latest: {
      build: number;
      date: string | null;
      recordedAt: string | null;
    } | null;
  }[];
}

export interface HistoryApiBuildIndex {
  build: number;
  date: string | null;
  server: string | null;
  /** One sentence on what it changed, with links; null until it is written. */
  summaryText: string | null;
  /** The diffs into this build, one per build they start from. */
  from: {
    build: number;
    server: string | null;
    summary: BuildChangeSummary;
  }[];
}

// ---------------------------------------------------------------------------
// Decisions
// ---------------------------------------------------------------------------

export type BuildAnnouncementPlan =
  /** Nothing announced yet: remember the newest build without posting it. */
  | { action: "seed"; build: number }
  | { action: "announce"; build: number }
  | { action: "none"; reason: "no-build" | "up-to-date" };

/**
 * What a run should do, given the newest Tranquility build the history holds
 * and the last one announced.
 *
 * The very first run only records the newest build, so that turning the job on
 * (or subscribing a channel) does not post the whole backlog. A build number
 * at or below the last one announced is old news; CCP's build numbers only
 * grow.
 */
export function planBuildAnnouncement(
  latest: number | null,
  lastAnnounced: number | null,
): BuildAnnouncementPlan {
  if (latest === null) return { action: "none", reason: "no-build" };
  if (lastAnnounced === null) return { action: "seed", build: latest };
  if (latest <= lastAnnounced) return { action: "none", reason: "up-to-date" };
  return { action: "announce", build: latest };
}

/**
 * Whether to leave a build for a later run because its summary may still be
 * written. Not once it is {@link SUMMARY_WAIT_MS} old, nor when nothing says how
 * old it is: some builds never get a summary.
 */
export function shouldWaitForSummary(
  summaryText: string | null,
  recordedAt: string | null,
  now: number,
): boolean {
  if (summaryText || !recordedAt) return false;
  return now - Date.parse(recordedAt) < SUMMARY_WAIT_MS;
}

/**
 * The builds newer than `lastAnnounced`, newest first, starting at `latest`.
 *
 * Each build's predecessor is the newest build with a diff into it, the one
 * its history page compares it with; its change summary is that diff's. The
 * walk follows predecessors until it reaches `lastAnnounced` (or anything
 * older), a build with no diff into it, or {@link MAX_BUILDS_PER_ANNOUNCEMENT}
 * builds. Builds placed on another server (Singularity builds Tranquility never
 * ran) are walked through but not listed.
 */
export async function collectNewBuilds(
  latest: number,
  lastAnnounced: number,
  readIndex: (build: number) => Promise<HistoryApiBuildIndex>,
): Promise<AnnouncedBuild[]> {
  const builds: AnnouncedBuild[] = [];
  let current: number | undefined = latest;
  for (
    let hops = 0;
    current !== undefined &&
    current > lastAnnounced &&
    hops < MAX_BUILDS_PER_ANNOUNCEMENT;
    hops++
  ) {
    const index = await readIndex(current);
    const previous = index.from.reduce<
      HistoryApiBuildIndex["from"][number] | undefined
    >((best, d) => (!best || d.build > best.build ? d : best), undefined);
    if (current === latest || index.server === ANNOUNCED_SERVER) {
      builds.push({
        build: index.build,
        date: index.date,
        summary: previous?.summary ?? null,
        summaryText: index.summaryText,
      });
    }
    current = previous?.build;
  }
  return builds;
}

// ---------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------

/** Where the job remembers what it announced. */
export interface AnnouncementState {
  lastAnnounced(): Promise<number | null>;
  /** Records `build` unless something is already recorded. */
  seed(build: number): Promise<void>;
  /** Whether this run won the right to post `build`. */
  claim(build: number): Promise<boolean>;
  release(build: number): Promise<void>;
  recordAnnounced(build: number): Promise<void>;
}

export interface AnnounceNewBuildsDeps {
  /** The web app's origin, without a trailing slash. */
  siteUrl: string;
  /** GETs a path of the web app as JSON; throws on any failure. */
  getJson: (path: string) => Promise<unknown>;
  state: AnnouncementState;
  /** `null` when no bot token is set. */
  notify: (message: DiscordMessage) => Promise<NotifyResult | null>;
  /** Epoch milliseconds. */
  now?: () => number;
}

export type AnnounceNewBuildsResult =
  | BuildAnnouncementPlan
  /** Its summary is not written yet: a later run posts it. */
  | { action: "waiting-for-summary"; build: number }
  | { action: "claimed-elsewhere"; build: number }
  | { action: "announced"; build: number; builds: number[] }
  /** Posting reached nobody (or there is no bot token): the next run retries. */
  | { action: "not-delivered"; build: number };

export async function announceNewBuildsOnce({
  siteUrl,
  getJson,
  state,
  notify,
  now = Date.now,
}: AnnounceNewBuildsDeps): Promise<AnnounceNewBuildsResult> {
  const meta = (await getJson("/api/history")) as HistoryApiMeta;
  const latest =
    meta.servers.find((s) => s.server === ANNOUNCED_SERVER)?.latest ?? null;
  const lastAnnounced = await state.lastAnnounced();
  const plan = planBuildAnnouncement(latest?.build ?? null, lastAnnounced);
  if (plan.action === "seed") {
    await state.seed(plan.build);
    return plan;
  }
  if (plan.action !== "announce" || !latest || lastAnnounced === null) {
    return plan;
  }

  const { build } = plan;
  const readIndex = async (b: number) =>
    (await getJson(`/api/history/diff/${b}`)) as HistoryApiBuildIndex;
  const newestIndex = await readIndex(build);
  if (shouldWaitForSummary(newestIndex.summaryText, latest.recordedAt, now())) {
    return { action: "waiting-for-summary", build };
  }
  if (!(await state.claim(build)))
    return { action: "claimed-elsewhere", build };

  let result: NotifyResult | null;
  let builds: AnnouncedBuild[];
  try {
    builds = await collectNewBuilds(build, lastAnnounced, async (b) =>
      b === build ? newestIndex : readIndex(b),
    );
    const [newest, ...earlier] = builds;
    result = await notify(
      newBuildMessage({
        siteUrl,
        server: ANNOUNCED_SERVER,
        build: newest ?? { build, date: latest.date, summary: null },
        earlier,
        recordedAt: latest.recordedAt,
      }),
    );
  } catch (error) {
    await state.release(build);
    throw error;
  }

  // No bot token, or every channel failed: nobody heard about it, so let the
  // next run post it. (No channel subscribed is not a failure: that advances,
  // so subscribing later does not replay old builds.)
  if (result === null || deliveredNowhere(result)) {
    await state.release(build);
    return { action: "not-delivered", build };
  }
  await state.recordAnnounced(build);
  return { action: "announced", build, builds: builds.map((b) => b.build) };
}

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------

/** `NEXT_PUBLIC_SITE_URL`'s origin, or production's when it is unset. */
export function resolveWebAppOrigin(siteUrl: string | undefined): string {
  const base = siteUrl?.trim() ? siteUrl : DEFAULT_SITE_URL;
  try {
    return new URL(base).origin;
  } catch {
    throw new NonRetriableError(
      `NEXT_PUBLIC_SITE_URL is not an absolute URL ("${base}"). Set it to the web app's origin, e.g. https://www.jita.space.`,
    );
  }
}

const getWebAppJson =
  (siteUrl: string) =>
  async (path: string): Promise<unknown> => {
    const url = new URL(path, siteUrl).href;
    const res = await fetch(url, {
      headers: {
        accept: "application/json",
        "user-agent": JITASPACE_USER_AGENT,
      },
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`${url} answered ${res.status}`);
    return res.json();
  };

const parseBuild = (value: string | null): number | null => {
  const n = Number(value);
  return value !== null && Number.isSafeInteger(n) && n > 0 ? n : null;
};

const redisAnnouncementState = async (): Promise<AnnouncementState> => {
  const redis = await getRedis();
  return {
    lastAnnounced: async () =>
      parseBuild(await redis.get(NEW_BUILD_LAST_ANNOUNCED_KEY)),
    seed: async (build) => {
      await redis.set(NEW_BUILD_LAST_ANNOUNCED_KEY, String(build), {
        condition: "NX",
      });
    },
    claim: async (build) =>
      (await redis.set(newBuildClaimKey(build), new Date().toISOString(), {
        condition: "NX",
        expiration: { type: "EX", value: CLAIM_SECONDS },
      })) === "OK",
    release: async (build) => {
      await redis.del(newBuildClaimKey(build));
    },
    recordAnnounced: async (build) => {
      await redis.set(NEW_BUILD_LAST_ANNOUNCED_KEY, String(build));
    },
  };
};

export const announceNewBuilds = defineJob<Record<string, never>>({
  id: "discord-announce-new-builds",
  name: "Announce new EVE builds on Discord",
  description:
    "Every 15 minutes, posts any Tranquility build newer than the last one announced to the channels subscribed to new-build.",
  trigger: { type: "cron", cron: "TZ=UTC */15 * * * *" },
  // One run at a time, so the last-announced marker only moves forward.
  singleton: true,
  retries: 2,
  handler: async (ctx) => {
    const siteUrl = resolveWebAppOrigin(env.NEXT_PUBLIC_SITE_URL);
    const result = await announceNewBuildsOnce({
      siteUrl,
      getJson: getWebAppJson(siteUrl),
      state: await redisAnnouncementState(),
      notify: (message) => notifyDiscord("new-build", message),
    });
    ctx.logger.info(`new-build: ${JSON.stringify(result)}`);
    return result;
  },
});
