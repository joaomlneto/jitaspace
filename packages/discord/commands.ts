import type { CommandDefinition } from "./types";
import { NOTIFICATION_EVENTS } from "./events";
import {
  ApplicationCommandOptionType,
  ApplicationIntegrationType,
  ChannelType,
  InteractionContextType,
} from "./types";

const eventOption = {
  type: ApplicationCommandOptionType.String,
  name: "event",
  description: "Which event",
  required: true,
  choices: Object.entries(NOTIFICATION_EVENTS).map(([value, description]) => ({
    name: `${value}: ${description}`.slice(0, 100),
    value,
  })),
};

const channelOption = {
  type: ApplicationCommandOptionType.Channel,
  name: "channel",
  description: "Which channel (defaults to this one)",
  channel_types: [ChannelType.GuildText, ChannelType.GuildAnnouncement],
};

/**
 * `/notify`: routes events to channels. Registered only in the admin server
 * (see `scripts/register-commands.ts`) and hidden from members without
 * Manage Server; the handler also checks the user against an allow-list.
 */
export const notifyCommand: CommandDefinition = {
  name: "notify",
  description: "Choose which JitaSpace events are posted where",
  // Manage Server (1 << 5).
  default_member_permissions: String(1 << 5),
  contexts: [InteractionContextType.Guild],
  integration_types: [ApplicationIntegrationType.GuildInstall],
  options: [
    {
      type: ApplicationCommandOptionType.SubCommand,
      name: "subscribe",
      description: "Post an event to a channel",
      options: [eventOption, channelOption],
    },
    {
      type: ApplicationCommandOptionType.SubCommand,
      name: "unsubscribe",
      description: "Stop posting an event to a channel",
      options: [eventOption, channelOption],
    },
    {
      type: ApplicationCommandOptionType.SubCommand,
      name: "list",
      description: "Show which events are posted where in this server",
    },
    {
      type: ApplicationCommandOptionType.SubCommand,
      name: "test",
      description:
        "Send a sample message to every channel an event is posted to",
      options: [eventOption],
    },
  ],
};

/**
 * `/type`: looks up an item. Registered globally, usable in servers and DMs,
 * and by people who added the app to their own account (user install).
 */
export const typeCommand: CommandDefinition = {
  name: "type",
  description: "Look up an EVE Online item on JitaSpace",
  contexts: [
    InteractionContextType.Guild,
    InteractionContextType.BotDm,
    InteractionContextType.PrivateChannel,
  ],
  integration_types: [
    ApplicationIntegrationType.GuildInstall,
    ApplicationIntegrationType.UserInstall,
  ],
  options: [
    {
      type: ApplicationCommandOptionType.String,
      name: "name",
      description: "Item name",
      required: true,
      autocomplete: true,
    },
  ],
};

/** Commands registered everywhere the app is installed. */
export const GLOBAL_COMMANDS: CommandDefinition[] = [typeCommand];

/** Commands registered only in the admin server. */
export const ADMIN_GUILD_COMMANDS: CommandDefinition[] = [notifyCommand];
