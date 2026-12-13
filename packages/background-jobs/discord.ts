import type {
  DiscordMessage,
  JobFailedMessageOptions,
  KillmailScrapeMessageOptions,
  NotificationEvent,
  Notify,
} from "@jitaspace/discord";
import {
  createDiscordRest,
  createNotifier,
  jobFailedMessage,
  killmailScrapeMessage,
} from "@jitaspace/discord";

import { prisma } from "./db";
import { env } from "./env";
import { getRedis } from "./kv";

/**
 * Lazy notifier: built on first use, like `kv`, so indexing the task bundle
 * opens nothing. `null` when no bot token is set, which turns every
 * notification into a no-op.
 */
let notifier: Notify | null | undefined;

const getNotifier = (): Notify | null => {
  notifier ??= env.DISCORD_BOT_TOKEN
    ? createNotifier({
        rest: createDiscordRest({ botToken: env.DISCORD_BOT_TOKEN }),
        db: prisma,
      })
    : null;
  return notifier;
};

/** Posts to every channel routed to the event. Never throws. */
export async function notifyDiscord(
  event: NotificationEvent,
  message: DiscordMessage,
): Promise<void> {
  await getNotifier()?.(event, message);
}

/** Status card from the zKillboard scraper (`killmail-scrape`). */
export const postUpdateCard = (options: KillmailScrapeMessageOptions) =>
  notifyDiscord("killmail-scrape", killmailScrapeMessage(options));

/**
 * A job that keeps failing (an ESI outage under a 5-minute schedule) posts
 * once per this many seconds, not on every run.
 */
const JOB_FAILED_QUIET_SECONDS = 60 * 60;

/** Posts a `job-failed` notification, at most once an hour per task. */
export async function notifyJobFailed(
  options: JobFailedMessageOptions,
): Promise<void> {
  if (!getNotifier()) return;
  try {
    const redis = await getRedis();
    const claimed = await redis.set(
      `discord:job-failed:${options.taskId}`,
      new Date().toISOString(),
      {
        condition: "NX",
        expiration: { type: "EX", value: JOB_FAILED_QUIET_SECONDS },
      },
    );
    if (claimed !== "OK") return;
  } catch (error) {
    // Without Redis there is no throttle; post rather than stay silent.
    console.warn("Discord job-failed throttle unavailable", error);
  }
  await notifyDiscord("job-failed", jobFailedMessage(options));
}
