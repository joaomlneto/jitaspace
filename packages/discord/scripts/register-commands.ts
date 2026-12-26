// A one-off CLI run by hand with the root .env; there is no app to inject its
// config, so it reads the environment directly.
/**
 * Registers the bot's slash commands with Discord. Run it after changing a
 * command or adding a notification event:
 *
 *   pnpm --filter @jitaspace/discord discord:register
 *
 * `/type` is registered globally (Discord can take a while to show changes to
 * global commands); `/subscribe`, `/unsubscribe` and `/subscriptions` only in
 * the admin server, `DISCORD_GUILD_ID`.
 * Each call replaces that scope's whole command list.
 */
import { ADMIN_GUILD_COMMANDS, GLOBAL_COMMANDS } from "../commands";
import { createDiscordRest } from "../rest";

const required = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
};

const botToken = required("DISCORD_BOT_TOKEN");
const applicationId = required("DISCORD_APPLICATION_ID");
const guildId = required("DISCORD_GUILD_ID");

const rest = createDiscordRest({ botToken });

const global = await rest.putCommands(applicationId, GLOBAL_COMMANDS);
console.log(`Global commands: ${global.map((c) => `/${c.name}`).join(", ")}`);

const guild = await rest.putCommands(
  applicationId,
  ADMIN_GUILD_COMMANDS,
  guildId,
);
console.log(
  `Commands in server ${guildId}: ${guild.map((c) => `/${c.name}`).join(", ")}`,
);
