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
 * What the subscription commands share: they are registered only in the admin
 * server (see `scripts/register-commands.ts`) and hidden from members without
 * Manage Server, and the handler also checks the user against an allow-list.
 */
const adminCommand = {
  // Manage Server (1 << 5).
  default_member_permissions: String(1 << 5),
  contexts: [InteractionContextType.Guild],
  integration_types: [ApplicationIntegrationType.GuildInstall],
} satisfies Partial<CommandDefinition>;

/** `/subscribe`: posts an event to a channel. */
export const subscribeCommand: CommandDefinition = {
  ...adminCommand,
  name: "subscribe",
  description: "Post a JitaSpace event to a channel",
  options: [eventOption, channelOption],
};

/** `/unsubscribe`: stops posting an event to a channel. */
export const unsubscribeCommand: CommandDefinition = {
  ...adminCommand,
  name: "unsubscribe",
  description: "Stop posting a JitaSpace event to a channel",
  options: [eventOption, channelOption],
};

/**
 * `/subscriptions`: lists which events are posted where in this server, or,
 * given `test`, sends a sample of that event to every channel it is posted to.
 */
export const subscriptionsCommand: CommandDefinition = {
  ...adminCommand,
  name: "subscriptions",
  description: "Show which JitaSpace events are posted where in this server",
  options: [
    {
      ...eventOption,
      name: "test",
      description: "Instead, send a sample of this event to its channels",
      required: false,
    },
  ],
};

/**
 * What the public commands share: usable in servers and DMs, and by people who
 * added the app to their own account (user install).
 */
const publicCommand = {
  contexts: [
    InteractionContextType.Guild,
    InteractionContextType.BotDm,
    InteractionContextType.PrivateChannel,
  ],
  integration_types: [
    ApplicationIntegrationType.GuildInstall,
    ApplicationIntegrationType.UserInstall,
  ],
} satisfies Partial<CommandDefinition>;

/** `/type`: looks up an item. */
export const typeCommand: CommandDefinition = {
  ...publicCommand,
  name: "type",
  description: "Look up an EVE Online item on JitaSpace",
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

/**
 * `/search`: finds an item, solar system, constellation, region, alliance,
 * faction or station by name.
 */
export const searchCommand: CommandDefinition = {
  ...publicCommand,
  name: "search",
  description: "Search EVE Online items, places and alliances on JitaSpace",
  options: [
    {
      type: ApplicationCommandOptionType.String,
      name: "query",
      description: "Name to search for",
      required: true,
      autocomplete: true,
    },
  ],
};

/** Commands registered everywhere the app is installed. */
export const GLOBAL_COMMANDS: CommandDefinition[] = [
  typeCommand,
  searchCommand,
];

/** Commands registered only in the admin server. */
export const ADMIN_GUILD_COMMANDS: CommandDefinition[] = [
  subscribeCommand,
  unsubscribeCommand,
  subscriptionsCommand,
];
