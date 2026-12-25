import * as Sentry from "@sentry/nextjs";

import type { DiscordRest, Notify } from "@jitaspace/discord";
import { createDiscordRest, createNotifier } from "@jitaspace/discord";

import { CONFIG } from "~/config/constants";
import { env } from "~/env";
import { prisma } from "~/lib/db";

/** The repository the deploy announcement links commits in. */
export const REPO = "joaomlneto/jitaspace";
export const REPO_URL = `https://github.com/${REPO}`;

/** The site's origin, without a trailing slash. */
export const siteUrl = CONFIG.SITE_URL.replace(/\/+$/, "");

/** Discord user ids allowed to run the subscription commands, from DISCORD_ADMIN_USER_IDS. */
export const discordAdminUserIds: ReadonlySet<string> = new Set(
  (env.DISCORD_ADMIN_USER_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean),
);

export const reportDiscordError = (error: unknown, channelId?: string) =>
  Sentry.captureException(error, {
    tags: { area: "discord" },
    extra: channelId ? { channelId } : undefined,
  });

let bot: { rest: DiscordRest; notify: Notify } | null | undefined;

/**
 * The bot's REST client and notifier, or `null` when DISCORD_BOT_TOKEN is
 * unset. Built on first use.
 */
export function getDiscordBot() {
  bot ??= env.DISCORD_BOT_TOKEN
    ? (() => {
        const rest = createDiscordRest({ botToken: env.DISCORD_BOT_TOKEN });
        return {
          rest,
          notify: createNotifier({
            rest,
            db: prisma,
            onError: reportDiscordError,
          }),
        };
      })()
    : null;
  return bot;
}
