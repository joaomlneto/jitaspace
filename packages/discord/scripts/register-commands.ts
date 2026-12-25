// A one-off CLI run by hand with the root .env; there is no app to inject its
// config, so it reads the environment directly.
/**
 * Registers the bot's slash commands with Discord:
 *
 *   pnpm --filter @jitaspace/discord discord:register
 *
 * The production web app does this itself when it starts on a commit whose
 * commands differ from the ones last registered (`registerDiscordCommands` in
 * `apps/web/lib`), so this is for a development bot, or for registering by
 * hand.
 *
 * `/type` is registered globally; `/subscribe`, `/unsubscribe` and
 * `/subscriptions` only in the admin server, `DISCORD_GUILD_ID`. Each call
 * replaces that scope's whole command list.
 */
import { registerCommands } from "../register";
import { createDiscordRest } from "../rest";

const required = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
};

const rest = createDiscordRest({ botToken: required("DISCORD_BOT_TOKEN") });
const guildId = required("DISCORD_GUILD_ID");

const { global, guild } = await registerCommands(rest, {
  applicationId: required("DISCORD_APPLICATION_ID"),
  guildId,
});
console.log(`Global commands: ${global.map((name) => `/${name}`).join(", ")}`);
console.log(
  `Commands in server ${guildId}: ${guild.map((name) => `/${name}`).join(", ")}`,
);
