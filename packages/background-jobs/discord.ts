import type {
  DiscordMessage,
  JobFailedMessageOptions,
  KillmailScrapeMessageOptions,
  NotificationEvent,
  Notify,
  NotifyResult,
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

/**
 * Posts to every channel routed to the event. Never throws. `null` when no
 * bot token is set.
 */
export async function notifyDiscord(
  event: NotificationEvent,
  message: DiscordMessage,
): Promise<NotifyResult | null> {
  return (await getNotifier()?.(event, message)) ?? null;
}

/** Status card from the zKillboard scraper (`killmail-scrape`). */
export const postUpdateCard = (options: KillmailScrapeMessageOptions) =>
  notifyDiscord("killmail-scrape", killmailScrapeMessage(options));

/**
 * A job that keeps failing (an ESI outage under a 5-minute schedule) posts
 * once per this many seconds, not on every run.
 */
const JOB_FAILED_QUIET_SECONDS = 60 * 60;

/**
 * Posts to every channel routed to the event, unless `key` was already posted
 * in the last `quietSeconds`. Never throws.
 */
export async function notifyDiscordOnce(
  key: string,
  quietSeconds: number,
  event: NotificationEvent,
  message: DiscordMessage,
): Promise<void> {
  if (!getNotifier()) return;
  const redisKey = `discord:${key}`;
  let redis: Awaited<ReturnType<typeof getRedis>> | undefined;
  try {
    redis = await getRedis();
    const claimed = await redis.set(redisKey, new Date().toISOString(), {
      condition: "NX",
      expiration: { type: "EX", value: quietSeconds },
    });
    if (claimed !== "OK") return;
  } catch (error) {
    // Without Redis there is no throttle; post rather than stay silent.
    console.warn(`Discord ${event} throttle unavailable`, error);
  }
  const result = await notifyDiscord(event, message);
  if (!result?.sent) {
    // Nobody heard about it, because every post failed or no channel is
    // subscribed yet: let the next call try again.
    await redis?.del(redisKey).catch(() => undefined);
  }
}

/** Posts a `job-failed` notification, at most once an hour per task. */
export const notifyJobFailed = (
  options: JobFailedMessageOptions,
): Promise<void> =>
  notifyDiscordOnce(
    `job-failed:${options.taskId}`,
    JOB_FAILED_QUIET_SECONDS,
    "job-failed",
    jobFailedMessage(options),
  );
