import type {
  DiscordMessage,
  IncursionChange,
  JobFailedMessageOptions,
  KillmailScrapeMessageOptions,
  NotificationEvent,
  Notify,
  NotifyResult,
} from "@jitaspace/discord";
import {
  createDiscordRest,
  createNotifier,
  deliveredNowhere,
  incursionMessage,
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
 * Says so in the run's log when a channel is subscribed to `event` but this
 * process has no bot token, so the post it should get is skipped. Without it
 * a missing token on the job runner looks exactly like nothing happening.
 */
async function warnNoBotToken(event: NotificationEvent): Promise<void> {
  try {
    const channels = await prisma.discordNotificationRoute.count({
      where: { event },
    });
    if (channels === 0) return;
    console.warn(
      `Not posting "${event}" to Discord: ${channels} channel${channels === 1 ? " is" : "s are"} subscribed, but DISCORD_BOT_TOKEN is not set`,
    );
  } catch (error) {
    console.warn(
      `Not posting "${event}" to Discord: DISCORD_BOT_TOKEN is not set`,
      error,
    );
  }
}

/**
 * The notifier, or `null` after logging why `event` will not be posted: no
 * bot token is set.
 */
async function notifierFor(event: NotificationEvent): Promise<Notify | null> {
  const notify = getNotifier();
  if (!notify) await warnNoBotToken(event);
  return notify;
}

/**
 * Posts to every channel routed to the event. Never throws. `null` when no
 * bot token is set.
 */
export async function notifyDiscord(
  event: NotificationEvent,
  message: DiscordMessage,
): Promise<NotifyResult | null> {
  return (await (await notifierFor(event))?.(event, message)) ?? null;
}

/** Where the posts link to; the live site when the env does not say. */
const siteUrl = () =>
  (env.NEXT_PUBLIC_SITE_URL ?? "https://www.jita.space").replace(/\/$/, "");

/**
 * Posts each incursion change to the `incursion` event's channels, reading the
 * incursions as committed and naming their places. Call it only after the
 * changes are committed. Never throws: a Discord or lookup failure is logged
 * and the job goes on.
 */
export async function notifyIncursionChanges(
  notifications: { incursionId: number; change: IncursionChange }[],
  observedAt: Date,
): Promise<void> {
  if (notifications.length === 0 || !(await notifierFor("incursion"))) return;
  try {
    const incursions = await prisma.incursion.findMany({
      where: {
        incursionId: { in: notifications.map((n) => n.incursionId) },
      },
      select: {
        incursionId: true,
        constellationId: true,
        factionId: true,
        stagingSolarSystemId: true,
        state: true,
        influence: true,
        hasBoss: true,
        _count: { select: { infestedSolarSystems: true } },
      },
    });
    const [constellations, systems, factions] = await Promise.all([
      prisma.constellation.findMany({
        where: {
          constellationId: { in: incursions.map((i) => i.constellationId) },
        },
        select: {
          constellationId: true,
          name: true,
          regionId: true,
          region: { select: { name: true } },
        },
      }),
      prisma.solarSystem.findMany({
        where: {
          solarSystemId: {
            in: incursions.flatMap((i) =>
              i.stagingSolarSystemId === null ? [] : [i.stagingSolarSystemId],
            ),
          },
        },
        select: { solarSystemId: true, name: true, securityStatus: true },
      }),
      prisma.faction.findMany({
        where: { factionId: { in: incursions.map((i) => i.factionId) } },
        select: { factionId: true, name: true },
      }),
    ]);
    const byId = <T, K extends keyof T>(rows: T[], key: K) =>
      new Map(rows.map((row) => [row[key], row]));
    const incursionById = byId(incursions, "incursionId");
    const constellationById = byId(constellations, "constellationId");
    const systemById = byId(systems, "solarSystemId");
    const factionById = byId(factions, "factionId");

    for (const { incursionId, change } of notifications) {
      const row = incursionById.get(incursionId);
      // Ours always have these; only an imported row lacks them.
      if (
        row?.stagingSolarSystemId == null ||
        row.influence === null ||
        row.hasBoss === null
      ) {
        continue;
      }
      const constellation = constellationById.get(row.constellationId);
      const staging = systemById.get(row.stagingSolarSystemId);
      const message = incursionMessage({
        siteUrl: siteUrl(),
        change,
        observedAt,
        incursion: {
          constellationId: row.constellationId,
          constellationName: constellation?.name,
          regionId: constellation?.regionId,
          regionName: constellation?.region?.name,
          stagingSolarSystemId: row.stagingSolarSystemId,
          stagingSolarSystemName: staging?.name,
          stagingSecurityStatus:
            staging === undefined ? undefined : Number(staging.securityStatus),
          factionId: row.factionId,
          factionName: factionById.get(row.factionId)?.name,
          state: row.state,
          influence: row.influence,
          hasBoss: row.hasBoss,
          infestedSolarSystemCount: row._count.infestedSolarSystems,
        },
      });
      await notifyDiscord("incursion", message); // NOSONAR: in order, one at a time
    }
  } catch (error) {
    console.warn("Could not post incursion changes to Discord", error);
  }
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
  if (!(await notifierFor("job-failed"))) return;
  const key = `discord:job-failed:${options.taskId}`;
  let redis: Awaited<ReturnType<typeof getRedis>> | undefined;
  try {
    redis = await getRedis();
    const claimed = await redis.set(key, new Date().toISOString(), {
      condition: "NX",
      expiration: { type: "EX", value: JOB_FAILED_QUIET_SECONDS },
    });
    if (claimed !== "OK") return;
  } catch (error) {
    // Without Redis there is no throttle; post rather than stay silent.
    console.warn("Discord job-failed throttle unavailable", error);
  }
  const result = await notifyDiscord("job-failed", jobFailedMessage(options));
  if (result && deliveredNowhere(result)) {
    // Nobody heard about it: let the task's next failure try again.
    await redis?.del(key).catch(() => undefined);
  }
}
