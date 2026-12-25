import { createHash } from "node:crypto";

import type { DiscordRest } from "./rest";
import { ADMIN_GUILD_COMMANDS, GLOBAL_COMMANDS } from "./commands";

/** Where the commands go: the application, and the admin server. */
export interface CommandScopes {
  applicationId: string;
  /** The admin server, where the subscription commands are registered. */
  guildId: string;
}

/**
 * A hash of everything a registration would send, and where. Equal
 * fingerprints mean registering again would change nothing, so a caller that
 * stores the last one it registered can skip the Discord calls.
 */
export function commandsFingerprint(scopes: CommandScopes): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        applicationId: scopes.applicationId,
        guildId: scopes.guildId,
        global: GLOBAL_COMMANDS,
        guild: ADMIN_GUILD_COMMANDS,
      }),
    )
    .digest("hex");
}

/** Command names as Discord shows them, for a log line: `/type, /subscribe`. */
export const commandNames = (names: string[]): string =>
  names.map((name) => `/${name}`).join(", ");

/**
 * Registers the bot's slash commands: `/type` globally, the subscription
 * commands only in the admin server. Each call replaces that scope's whole
 * command list, so it is safe to repeat, and a command missing from the list
 * is deleted. Resolves to the names Discord now has in each scope.
 */
export async function registerCommands(
  rest: Pick<DiscordRest, "putCommands">,
  { applicationId, guildId }: CommandScopes,
): Promise<{ global: string[]; guild: string[] }> {
  const global = await rest.putCommands(applicationId, GLOBAL_COMMANDS);
  const guild = await rest.putCommands(
    applicationId,
    ADMIN_GUILD_COMMANDS,
    guildId,
  );
  return {
    global: global.map((command) => command.name),
    guild: guild.map((command) => command.name),
  };
}
