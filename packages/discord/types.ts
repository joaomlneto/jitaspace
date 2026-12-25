/**
 * The small part of Discord's API this package uses, typed by hand rather than
 * pulled from a dependency. Field names follow Discord's JSON (snake_case).
 *
 * @see https://discord.com/developers/docs/interactions/receiving-and-responding
 */

export const InteractionType = {
  Ping: 1,
  ApplicationCommand: 2,
  ApplicationCommandAutocomplete: 4,
} as const;

export const InteractionResponseType = {
  Pong: 1,
  ChannelMessageWithSource: 4,
  ApplicationCommandAutocompleteResult: 8,
} as const;

export const ApplicationCommandOptionType = {
  SubCommand: 1,
  String: 3,
  Channel: 7,
} as const;

export const ChannelType = {
  GuildText: 0,
  GuildAnnouncement: 5,
} as const;

/** Where a command can be used: a server, a DM with the bot, other DMs. */
export const InteractionContextType = {
  Guild: 0,
  BotDm: 1,
  PrivateChannel: 2,
} as const;

/** How the app is installed: added to a server, or to a user's account. */
export const ApplicationIntegrationType = {
  GuildInstall: 0,
  UserInstall: 1,
} as const;

/** Message flag that shows a reply only to the user who ran the command. */
export const EPHEMERAL = 1 << 6;

/** Discord error codes that mean a channel can no longer be posted to. */
export const DiscordErrorCode = {
  UnknownChannel: 10003,
  MissingAccess: 50001,
  MissingPermissions: 50013,
} as const;

export interface DiscordUser {
  id: string;
  username: string;
  global_name?: string | null;
}

export interface InteractionOption {
  name: string;
  type: number;
  value?: string | number | boolean;
  focused?: boolean;
  options?: InteractionOption[];
}

export interface Interaction {
  id: string;
  type: number;
  token: string;
  guild_id?: string;
  channel_id?: string;
  /** Set when the command was run in a server. */
  member?: { user: DiscordUser; permissions?: string };
  /** Set when the command was run in a DM. */
  user?: DiscordUser;
  data?: {
    id: string;
    name: string;
    type?: number;
    options?: InteractionOption[];
  };
}

export interface EmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

export interface Embed {
  title?: string;
  url?: string;
  description?: string;
  color?: number;
  fields?: EmbedField[];
  thumbnail?: { url: string };
  footer?: { text: string };
  timestamp?: string;
}

export interface DiscordMessage {
  content?: string;
  embeds?: Embed[];
  flags?: number;
  allowed_mentions?: { parse: string[] };
}

export interface AutocompleteChoice {
  name: string;
  value: string;
}

export type InteractionResponse =
  | { type: typeof InteractionResponseType.Pong }
  | {
      type: typeof InteractionResponseType.ChannelMessageWithSource;
      data: DiscordMessage;
    }
  | {
      type: typeof InteractionResponseType.ApplicationCommandAutocompleteResult;
      data: { choices: AutocompleteChoice[] };
    };

export interface CommandOptionDefinition {
  type: number;
  name: string;
  description: string;
  required?: boolean;
  autocomplete?: boolean;
  choices?: { name: string; value: string }[];
  channel_types?: number[];
  options?: CommandOptionDefinition[];
}

export interface CommandDefinition {
  name: string;
  description: string;
  options?: CommandOptionDefinition[];
  /** Permission bits as a string; "0" hides the command from everyone but admins. */
  default_member_permissions?: string | null;
  contexts?: number[];
  integration_types?: number[];
}
