import type { Db } from "@jitaspace/db";

import type { NotificationEvent } from "./events";
import type { Notify } from "./notify";
import type { DiscordRest } from "./rest";
import type { SearchDb } from "./search";
import type {
  AutocompleteChoice,
  DiscordMessage,
  Interaction,
  InteractionOption,
  InteractionResponse,
} from "./types";
import { isNotificationEvent, NOTIFICATION_EVENTS } from "./events";
import { escapeMarkdown, typeMessage } from "./messages";
import {
  AUTOCOMPLETE_LIMIT,
  search,
  searchChoices,
  searchReply,
} from "./search";
import { EPHEMERAL, InteractionResponseType, InteractionType } from "./types";

export interface InteractionDeps {
  db: Pick<Db, "discordNotificationRoute"> & SearchDb;
  rest: DiscordRest;
  notify: Notify;
  /** Discord user ids allowed to run the subscription commands. Empty: nobody is. */
  adminUserIds: ReadonlySet<string>;
  /** The site's origin, without a trailing slash. */
  siteUrl: string;
  /** Where to report an unexpected failure; defaults to console.error. */
  onError?: (error: unknown) => void;
}

const reply = (
  data: DiscordMessage,
  { ephemeral = false } = {},
): InteractionResponse => ({
  type: InteractionResponseType.ChannelMessageWithSource,
  data: {
    ...data,
    flags: ephemeral ? EPHEMERAL : undefined,
    allowed_mentions: { parse: [] },
  },
});

const privateReply = (content: string) =>
  reply({ content }, { ephemeral: true });

const choices = (list: AutocompleteChoice[]): InteractionResponse => ({
  type: InteractionResponseType.ApplicationCommandAutocompleteResult,
  data: { choices: list },
});

const optionValue = (
  options: InteractionOption[] | undefined,
  name: string,
): string | undefined => {
  const value = options?.find((option) => option.name === name)?.value;
  return value === undefined ? undefined : String(value);
};

const userIdOf = (interaction: Interaction) =>
  interaction.member?.user.id ?? interaction.user?.id;

/** Published items whose name starts with, then contains, the query. */
async function searchTypes(
  db: InteractionDeps["db"],
  query: string,
): Promise<AutocompleteChoice[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const select = { typeId: true, name: true } as const;
  const startsWith = await db.type.findMany({
    where: { published: true, name: { startsWith: q, mode: "insensitive" } },
    select,
    orderBy: { name: "asc" },
    take: AUTOCOMPLETE_LIMIT,
  });
  const found = [...startsWith];
  if (found.length < AUTOCOMPLETE_LIMIT) {
    const contains = await db.type.findMany({
      where: {
        published: true,
        name: { contains: q, mode: "insensitive" },
        typeId: { notIn: found.map((type) => type.typeId) },
      },
      select,
      orderBy: { name: "asc" },
      take: AUTOCOMPLETE_LIMIT - found.length,
    });
    found.push(...contains);
  }
  return found.map(({ typeId, name }) => ({
    name: name.slice(0, 100),
    value: String(typeId),
  }));
}

/**
 * The item a `/type` argument names: an id (what autocomplete fills in), else
 * an exact name, else the first published item whose name starts with it.
 */
async function findType(db: InteractionDeps["db"], value: string) {
  const include = { group: { include: { category: true } } } as const;
  if (/^\d{1,9}$/.test(value)) {
    const byId = await db.type.findUnique({
      where: { typeId: Number(value) },
      include,
    });
    if (byId) return byId;
  }
  return (
    (await db.type.findFirst({
      where: { published: true, name: { equals: value, mode: "insensitive" } },
      include,
    })) ??
    (await db.type.findFirst({
      where: {
        published: true,
        name: { startsWith: value, mode: "insensitive" },
      },
      orderBy: { name: "asc" },
      include,
    }))
  );
}

async function handleType(
  interaction: Interaction,
  deps: InteractionDeps,
): Promise<InteractionResponse> {
  const value = optionValue(interaction.data?.options, "name")?.trim();
  if (!value) return privateReply("Give an item name.");
  const type = await findType(deps.db, value);
  if (!type) {
    return privateReply(`No item called “${escapeMarkdown(value)}”.`);
  }
  return reply(typeMessage({ siteUrl: deps.siteUrl, type }));
}

async function handleSearch(
  interaction: Interaction,
  deps: InteractionDeps,
): Promise<InteractionResponse> {
  const value = optionValue(interaction.data?.options, "query")?.trim();
  if (!value) return privateReply("Give a name to search for.");
  const message = await searchReply(deps.db, value, deps.siteUrl);
  if (!message) {
    return privateReply(`Nothing found for “${escapeMarkdown(value)}”.`);
  }
  return reply(message);
}

const testMessage = (event: NotificationEvent): DiscordMessage => ({
  embeds: [
    {
      title: "Test notification",
      description: `This channel receives **${event}** notifications: ${NOTIFICATION_EVENTS[event].toLowerCase()}.`,
      color: 0x868e96,
    },
  ],
});

/** The commands that edit where events are posted. */
const SUBSCRIPTION_COMMANDS = new Set([
  "subscribe",
  "unsubscribe",
  "subscriptions",
]);

async function handleSubscriptions(
  interaction: Interaction,
  deps: InteractionDeps,
): Promise<InteractionResponse> {
  const userId = userIdOf(interaction);
  if (!userId || !deps.adminUserIds.has(userId)) {
    return privateReply("You are not allowed to configure notifications.");
  }
  const guildId = interaction.guild_id;
  if (!guildId) return privateReply("Run this in a server.");

  const options = interaction.data?.options;
  const event = optionValue(options, "event");
  const channelId = optionValue(options, "channel") ?? interaction.channel_id;
  const routes = deps.db.discordNotificationRoute;

  switch (interaction.data?.name) {
    case "subscriptions": {
      const test = optionValue(options, "test");
      if (test !== undefined) {
        if (!isNotificationEvent(test)) return privateReply("Pick an event.");
        const { sent, failed } = await deps.notify(test, testMessage(test));
        if (sent + failed === 0) {
          return privateReply(`No channel receives **${test}**.`);
        }
        return privateReply(
          `Sent to ${sent} channel${sent === 1 ? "" : "s"}` +
            (failed > 0 ? `; ${failed} failed.` : "."),
        );
      }
      const list = await routes.findMany({
        where: { guildId },
        orderBy: [{ event: "asc" }, { channelId: "asc" }],
      });
      if (list.length === 0) {
        return privateReply(
          "No events are posted in this server. Add one with `/subscribe`.",
        );
      }
      return privateReply(
        list
          .map((route) => `• **${route.event}** → <#${route.channelId}>`)
          .join("\n"),
      );
    }

    case "subscribe": {
      if (!isNotificationEvent(event) || !channelId) {
        return privateReply("Pick an event and a channel.");
      }
      const where = { channelId_event: { channelId, event } };
      const existed = (await routes.findUnique({ where })) !== null;
      await routes.upsert({
        where,
        create: { guildId, channelId, event, createdBy: userId },
        update: {},
      });
      // Saved first, so the channel is only told once it is true. A channel
      // the bot cannot write to is then refused, rather than kept and failing
      // on every event.
      try {
        await deps.rest.createMessage(channelId, {
          content: `This channel will now receive **${event}** notifications.`,
        });
      } catch (error) {
        if (!existed) await routes.deleteMany({ where: { channelId, event } });
        return privateReply(
          `I can't post in <#${channelId}>: ${error instanceof Error ? error.message : String(error)}. Check that I can see the channel and send messages there.`,
        );
      }
      return privateReply(`Posting **${event}** to <#${channelId}>.`);
    }

    case "unsubscribe": {
      if (!isNotificationEvent(event) || !channelId) {
        return privateReply("Pick an event and a channel.");
      }
      const { count } = await routes.deleteMany({
        where: { guildId, channelId, event },
      });
      return privateReply(
        count > 0
          ? `Stopped posting **${event}** to <#${channelId}>.`
          : `**${event}** was not posted to <#${channelId}>.`,
      );
    }

    default:
      return privateReply("Unknown command.");
  }
}

/**
 * Answers one interaction (a slash command or an autocomplete request).
 * The caller must have checked the request's signature first.
 *
 * Discord waits 3 seconds for this answer, so every path is a few queries and
 * at most one message.
 */
export async function handleInteraction(
  interaction: Interaction,
  deps: InteractionDeps,
): Promise<InteractionResponse> {
  if (interaction.type === InteractionType.Ping) {
    return { type: InteractionResponseType.Pong };
  }
  const onError = deps.onError ?? ((error: unknown) => console.error(error));
  const command = interaction.data?.name;

  if (interaction.type === InteractionType.ApplicationCommandAutocomplete) {
    const focused = interaction.data?.options?.find((option) => option.focused);
    const query = String(focused?.value ?? "");
    try {
      if (command === "type") return choices(await searchTypes(deps.db, query));
      if (command === "search") {
        return choices(searchChoices(await search(deps.db, query)));
      }
      return choices([]);
    } catch (error) {
      onError(error);
      return choices([]);
    }
  }

  if (interaction.type === InteractionType.ApplicationCommand) {
    try {
      if (command === "type") return await handleType(interaction, deps);
      if (command === "search") return await handleSearch(interaction, deps);
      if (command && SUBSCRIPTION_COMMANDS.has(command)) {
        return await handleSubscriptions(interaction, deps);
      }
      return privateReply("Unknown command.");
    } catch (error) {
      onError(error);
      return privateReply("Something went wrong. Try again in a moment.");
    }
  }

  return privateReply("Unsupported interaction.");
}
