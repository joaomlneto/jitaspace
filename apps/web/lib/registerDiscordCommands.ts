import { commandsFingerprint, registerCommands } from "@jitaspace/discord";

import type { redis as KvRedis } from "~/lib/kv";
import { env } from "~/env";
import { getDiscordBot, reportDiscordError } from "~/lib/discord";

/** The fingerprint of the commands last registered, kept with no expiry. */
const REGISTERED_KEY = "discord:commands:registered";
/** Claimed by the first server to start on new commands; the rest stay quiet. */
const claimKey = (fingerprint: string) =>
  `discord:commands:registering:${fingerprint}`;
/** How long a claim stands, so a server that died mid-way is retried. */
const CLAIM_TTL_SECONDS = 5 * 60;

/**
 * Registers the bot's slash commands with Discord when they differ from the
 * ones last registered, so a deploy that adds a command or a notification
 * event needs no separate step. Most deploys change neither and make no
 * Discord call at all.
 *
 * Runs only where `announceDeploy` does: the production deployment that opted
 * in with DISCORD_ANNOUNCE_DEPLOYS. That is the deployment Discord sends
 * interactions to, so the commands registered are the ones its code answers.
 * A preview, or a standby copy on an older commit, would otherwise overwrite
 * them. A rollback re-registers the older commands, which is what the rolled
 * back code answers. Never throws.
 */
export async function registerDiscordCommands(): Promise<void> {
  const bot = getDiscordBot();
  if (
    env.DISCORD_ANNOUNCE_DEPLOYS !== "1" ||
    env.NODE_ENV !== "production" ||
    !bot
  ) {
    return;
  }
  const applicationId = env.DISCORD_APPLICATION_ID;
  const guildId = env.DISCORD_GUILD_ID;
  if (!applicationId || !guildId) {
    console.warn(
      "Discord commands not registered: set DISCORD_APPLICATION_ID and DISCORD_GUILD_ID.",
    );
    return;
  }

  const fingerprint = commandsFingerprint({ applicationId, guildId });
  // Imported here: the module connects to Redis as it loads.
  let redis: typeof KvRedis | undefined;
  let claimed = false;
  try {
    ({ redis } = await import("~/lib/kv"));
    if ((await redis.get(REGISTERED_KEY)) === fingerprint) return;
    claimed =
      (await redis.set(claimKey(fingerprint), new Date().toISOString(), {
        condition: "NX",
        expiration: { type: "EX", value: CLAIM_TTL_SECONDS },
      })) === "OK";
    if (!claimed) return;

    const { global, guild } = await registerCommands(bot.rest, {
      applicationId,
      guildId,
    });
    await redis.set(REGISTERED_KEY, fingerprint);
    console.info(
      `Registered Discord commands: ${[...global, ...guild].map((name) => `/${name}`).join(", ")}`,
    );
  } catch (error) {
    reportDiscordError(error);
    // Give the claim back, so the next server to start tries again.
    if (claimed) {
      await redis?.del(claimKey(fingerprint)).catch(() => undefined);
    }
  }
}
