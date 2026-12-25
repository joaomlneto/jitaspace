import type { DeployCommit } from "@jitaspace/discord";
import { deliveredNowhere, deployMessage } from "@jitaspace/discord";

import type { redis as KvRedis } from "~/lib/kv";
import { env } from "~/env";
import {
  getDiscordBot,
  REPO,
  REPO_URL,
  reportDiscordError,
  siteUrl,
} from "~/lib/discord";

/** Claimed by the first server to start on a commit; the rest stay quiet. */
const announcedKey = (commit: string) => `discord:deploy:announced:${commit}`;
/** The commit announced last, for the "what changed" list. */
const LAST_ANNOUNCED_KEY = "discord:deploy:last";
const ANNOUNCED_TTL_SECONDS = 90 * 24 * 60 * 60;

interface CompareResponse {
  total_commits?: number;
  commits?: { sha: string; commit: { message: string } }[];
}

const COMPARE_PAGE_SIZE = 100;

async function fetchCompare(
  from: string,
  to: string,
  page?: number,
): Promise<CompareResponse | null> {
  const query = page ? `?per_page=${COMPARE_PAGE_SIZE}&page=${page}` : "";
  const response = await fetch(
    `https://api.github.com/repos/${REPO}/compare/${from}...${to}${query}`,
    {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "JitaSpace (https://www.jita.space)",
      },
      signal: AbortSignal.timeout(5000),
    },
  );
  return response.ok ? ((await response.json()) as CompareResponse) : null;
}

/**
 * The newest commits between two commits, oldest first, and how many there
 * are in all. GitHub lists them oldest first, at most 250 in one response, so
 * a longer range takes the last page or two instead.
 */
async function listCommits(
  from: string,
  to: string,
): Promise<{ commits: DeployCommit[]; total: number }> {
  const first = await fetchCompare(from, to);
  let commits = first?.commits ?? [];
  const total = first?.total_commits ?? commits.length;
  if (total > commits.length) {
    const lastPage = Math.ceil(total / COMPARE_PAGE_SIZE);
    const pages = await Promise.all(
      (lastPage > 1 ? [lastPage - 1, lastPage] : [lastPage]).map((page) =>
        fetchCompare(from, to, page),
      ),
    );
    commits = pages.flatMap((page) => page?.commits ?? []);
  }
  return {
    commits: commits.map(({ sha, commit }) => ({
      sha,
      title: commit.message.split("\n", 1)[0] ?? "",
    })),
    total,
  };
}

/**
 * Posts the `deploy` Discord notification, once per commit however many
 * servers start on it or how often they restart: the first to claim the
 * commit in Redis announces it. Runs only in production servers that opted in
 * with DISCORD_ANNOUNCE_DEPLOYS, and never throws.
 */
export async function announceDeploy(): Promise<void> {
  const commit = env.DEPLOYED_COMMIT;
  const bot = getDiscordBot();
  if (
    env.DISCORD_ANNOUNCE_DEPLOYS !== "1" ||
    env.NODE_ENV !== "production" ||
    !commit ||
    !bot
  ) {
    return;
  }
  // Imported here: the module connects to Redis as it loads.
  let redis: typeof KvRedis | undefined;
  let claimed = false;
  try {
    ({ redis } = await import("~/lib/kv"));
    claimed =
      (await redis.set(announcedKey(commit), new Date().toISOString(), {
        condition: "NX",
        expiration: { type: "EX", value: ANNOUNCED_TTL_SECONDS },
      })) === "OK";
    if (!claimed) return;

    const previousCommit = (await redis.get(LAST_ANNOUNCED_KEY)) ?? undefined;
    const { commits, total } =
      previousCommit && previousCommit !== commit
        ? await listCommits(previousCommit, commit).catch(() => ({
            commits: [],
            total: 0,
          }))
        : { commits: [], total: 0 };

    const result = await bot.notify(
      "deploy",
      deployMessage({
        siteUrl,
        repoUrl: REPO_URL,
        commit,
        previousCommit,
        commits,
        totalCommits: total,
      }),
    );
    if (deliveredNowhere(result)) {
      // Give the commit back, so the next server to start on it tries again,
      // and keep the previous commit, so that try lists these changes too.
      await redis.del(announcedKey(commit));
      return;
    }
    await redis.set(LAST_ANNOUNCED_KEY, commit);
  } catch (error) {
    reportDiscordError(error);
    if (claimed) await redis?.del(announcedKey(commit)).catch(() => undefined);
  }
}
