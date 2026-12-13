import type { DeployCommit } from "@jitaspace/discord";
import { deployMessage } from "@jitaspace/discord";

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

/** Commits between two others, oldest first; empty when GitHub can't say. */
async function listCommits(from: string, to: string): Promise<DeployCommit[]> {
  const response = await fetch(
    `https://api.github.com/repos/${REPO}/compare/${from}...${to}`,
    {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "JitaSpace (https://www.jita.space)",
      },
      signal: AbortSignal.timeout(5000),
    },
  );
  if (!response.ok) return [];
  const { commits = [] } = (await response.json()) as {
    commits?: { sha: string; commit: { message: string } }[];
  };
  return commits.map(({ sha, commit }) => ({
    sha,
    title: commit.message.split("\n", 1)[0] ?? "",
  }));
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
  try {
    // Imported here: the module connects to Redis as it loads.
    const { redis } = await import("~/lib/kv");
    const claimed = await redis.set(
      announcedKey(commit),
      new Date().toISOString(),
      {
        condition: "NX",
        expiration: { type: "EX", value: ANNOUNCED_TTL_SECONDS },
      },
    );
    if (claimed !== "OK") return;

    const previousCommit = (await redis.get(LAST_ANNOUNCED_KEY)) ?? undefined;
    await redis.set(LAST_ANNOUNCED_KEY, commit);

    const commits =
      previousCommit && previousCommit !== commit
        ? await listCommits(previousCommit, commit).catch(() => [])
        : [];

    await bot.notify(
      "deploy",
      deployMessage({
        siteUrl,
        repoUrl: REPO_URL,
        commit,
        previousCommit,
        commits,
      }),
    );
  } catch (error) {
    reportDiscordError(error);
  }
}
