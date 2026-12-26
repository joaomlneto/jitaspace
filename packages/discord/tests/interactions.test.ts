import { describe, expect, it, jest } from "@jest/globals";

import type { InteractionDeps } from "../interactions";
import type { Interaction } from "../types";
import { handleInteraction } from "../interactions";
import { DiscordApiError } from "../rest";
import {
  ApplicationCommandOptionType,
  EPHEMERAL,
  InteractionResponseType,
  InteractionType,
} from "../types";

const ADMIN = "100";

const rifter = {
  typeId: 587,
  name: "Rifter",
  description: "The <b>Rifter</b> is a frigate.",
  group: { name: "Frigate", category: { name: "Ship" } },
};

const setup = () => {
  const type = {
    findMany: jest.fn((_args: unknown) =>
      Promise.resolve([{ typeId: 587, name: "Rifter" }]),
    ),
    findUnique: jest.fn((_args: unknown) => Promise.resolve(rifter)),
    findFirst: jest.fn((_args: unknown) =>
      Promise.resolve(null as typeof rifter | null),
    ),
  };
  const routes = {
    findMany: jest.fn((_args: unknown) => Promise.resolve([] as unknown[])),
    findUnique: jest.fn((_args: unknown) => Promise.resolve(null as unknown)),
    upsert: jest.fn((_args: unknown) => Promise.resolve({})),
    deleteMany: jest.fn((_args: unknown) => Promise.resolve({ count: 1 })),
  };
  const createMessage = jest.fn((_channelId: string, _message: unknown) =>
    Promise.resolve({ id: "m" }),
  );
  const notify = jest.fn((_event: string, _message: unknown) =>
    Promise.resolve({ sent: 2, failed: 0, removed: 0, lookupFailed: false }),
  );
  const deps = {
    db: { type, discordNotificationRoute: routes },
    rest: { createMessage },
    notify,
    adminUserIds: new Set([ADMIN]),
    siteUrl: "https://www.jita.space",
    onError: jest.fn(),
  } as unknown as InteractionDeps;
  return { deps, type, routes, createMessage, notify };
};

/** One of the subscription commands, as an admin runs it in channel c-here. */
const adminCommand = (
  name: string,
  options: Record<string, string> = {},
  userId = ADMIN,
): Interaction => ({
  id: "i",
  token: "t",
  type: InteractionType.ApplicationCommand,
  guild_id: "g1",
  channel_id: "c-here",
  member: { user: { id: userId, username: "u" } },
  data: {
    id: "cmd",
    name,
    options: Object.entries(options).map(([option, value]) => ({
      name: option,
      type: ApplicationCommandOptionType.String,
      value,
    })),
  },
});

const typeCommand = (value: string): Interaction => ({
  id: "i",
  token: "t",
  type: InteractionType.ApplicationCommand,
  user: { id: "someone", username: "u" },
  data: {
    id: "cmd",
    name: "type",
    options: [
      { name: "name", type: ApplicationCommandOptionType.String, value },
    ],
  },
});

const content = (response: Awaited<ReturnType<typeof handleInteraction>>) =>
  "data" in response && "content" in response.data
    ? response.data.content
    : undefined;

describe("handleInteraction", () => {
  it("answers Discord's ping", async () => {
    const { deps } = setup();
    expect(
      await handleInteraction(
        { id: "i", token: "t", type: InteractionType.Ping },
        deps,
      ),
    ).toEqual({ type: InteractionResponseType.Pong });
  });

  describe("/type", () => {
    it("suggests items as the user types", async () => {
      const { deps, type } = setup();
      const response = await handleInteraction(
        {
          id: "i",
          token: "t",
          type: InteractionType.ApplicationCommandAutocomplete,
          data: {
            id: "cmd",
            name: "type",
            options: [{ name: "name", type: 3, value: "rif", focused: true }],
          },
        },
        deps,
      );
      expect(response).toEqual({
        type: InteractionResponseType.ApplicationCommandAutocompleteResult,
        data: {
          choices: [
            { name: "Rifter", value: "587" },
            { name: "Rifter", value: "587" },
          ],
        },
      });
      expect(type.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            published: true,
            name: { startsWith: "rif", mode: "insensitive" },
          },
        }),
      );
    });

    it("suggests nothing for a one-letter query", async () => {
      const { deps, type } = setup();
      const response = await handleInteraction(
        {
          id: "i",
          token: "t",
          type: InteractionType.ApplicationCommandAutocomplete,
          data: {
            id: "cmd",
            name: "type",
            options: [{ name: "name", type: 3, value: "r", focused: true }],
          },
        },
        deps,
      );
      expect(response).toEqual({
        type: InteractionResponseType.ApplicationCommandAutocompleteResult,
        data: { choices: [] },
      });
      expect(type.findMany).not.toHaveBeenCalled();
    });

    it("replies with the item picked from the suggestions", async () => {
      const { deps, type } = setup();
      const response = await handleInteraction(typeCommand("587"), deps);
      expect(type.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { typeId: 587 } }),
      );
      expect(response).toMatchObject({
        type: InteractionResponseType.ChannelMessageWithSource,
        data: {
          embeds: [
            {
              title: "Rifter",
              url: "https://www.jita.space/type/587",
              description: "The Rifter is a frigate.",
            },
          ],
        },
      });
      expect("data" in response && response.data).not.toHaveProperty(
        "flags",
        EPHEMERAL,
      );
    });

    it("finds an item by a typed name", async () => {
      const { deps, type } = setup();
      type.findFirst.mockResolvedValueOnce(rifter);
      const response = await handleInteraction(typeCommand("rifter"), deps);
      expect(type.findUnique).not.toHaveBeenCalled();
      expect(response).toMatchObject({
        data: { embeds: [{ title: "Rifter" }] },
      });
    });

    it("says so, privately, when nothing matches", async () => {
      const { deps } = setup();
      const response = await handleInteraction(typeCommand("zzz"), deps);
      expect(content(response)).toContain("No item called");
      expect(response).toMatchObject({ data: { flags: EPHEMERAL } });
    });

    it("answers rather than failing when the database is down", async () => {
      const { deps, type } = setup();
      type.findUnique.mockRejectedValue(new Error("down"));
      const response = await handleInteraction(typeCommand("587"), deps);
      expect(content(response)).toContain("Something went wrong");
      expect(deps.onError).toHaveBeenCalled();
    });
  });

  describe("/subscribe, /unsubscribe and /subscriptions", () => {
    it("refuses anyone outside the allow-list", async () => {
      const { deps, routes } = setup();
      const response = await handleInteraction(
        adminCommand("subscriptions", {}, "999"),
        deps,
      );
      expect(content(response)).toContain("not allowed");
      expect(routes.findMany).not.toHaveBeenCalled();
    });

    it("refuses everyone when the allow-list is empty", async () => {
      const { deps } = setup();
      const response = await handleInteraction(adminCommand("subscriptions"), {
        ...deps,
        adminUserIds: new Set(),
      });
      expect(content(response)).toContain("not allowed");
    });

    it("saves the route, then confirms in the channel", async () => {
      const { deps, routes, createMessage } = setup();
      const response = await handleInteraction(
        adminCommand("subscribe", { event: "deploy" }),
        deps,
      );
      expect(createMessage).toHaveBeenCalledWith("c-here", expect.anything());
      expect(routes.upsert).toHaveBeenCalledWith({
        where: { channelId_event: { channelId: "c-here", event: "deploy" } },
        create: {
          guildId: "g1",
          channelId: "c-here",
          event: "deploy",
          createdBy: ADMIN,
        },
        update: {},
      });
      expect(routes.upsert.mock.invocationCallOrder[0]).toBeLessThan(
        createMessage.mock.invocationCallOrder[0] ?? 0,
      );
      expect(content(response)).toBe("Posting **deploy** to <#c-here>.");
      expect(response).toMatchObject({ data: { flags: EPHEMERAL } });
    });

    it("does not keep a channel the bot cannot post to", async () => {
      const { deps, routes, createMessage } = setup();
      createMessage.mockRejectedValue(
        new DiscordApiError(403, 50001, "Missing Access"),
      );
      const response = await handleInteraction(
        adminCommand("subscribe", { event: "deploy", channel: "c-other" }),
        deps,
      );
      expect(routes.deleteMany).toHaveBeenCalledWith({
        where: { channelId: "c-other", event: "deploy" },
      });
      expect(content(response)).toContain("I can't post in <#c-other>");
    });

    it("keeps a route that already existed when the confirmation fails", async () => {
      const { deps, routes, createMessage } = setup();
      routes.findUnique.mockResolvedValue({ channelId: "c-other" });
      createMessage.mockRejectedValue(
        new DiscordApiError(403, 50001, "Missing Access"),
      );
      await handleInteraction(
        adminCommand("subscribe", { event: "deploy", channel: "c-other" }),
        deps,
      );
      expect(routes.deleteMany).not.toHaveBeenCalled();
    });

    it("rejects an unknown event", async () => {
      const { deps, routes } = setup();
      const response = await handleInteraction(
        adminCommand("subscribe", { event: "nope" }),
        deps,
      );
      expect(routes.upsert).not.toHaveBeenCalled();
      expect(content(response)).toContain("Pick an event");
    });

    it("unsubscribes", async () => {
      const { deps, routes } = setup();
      const response = await handleInteraction(
        adminCommand("unsubscribe", { event: "job-failed", channel: "c2" }),
        deps,
      );
      expect(routes.deleteMany).toHaveBeenCalledWith({
        where: { guildId: "g1", channelId: "c2", event: "job-failed" },
      });
      expect(content(response)).toContain("Stopped posting");
    });

    it("lists this server's routes", async () => {
      const { deps, routes } = setup();
      routes.findMany.mockResolvedValue([
        { event: "deploy", channelId: "c1" },
        { event: "job-failed", channelId: "c2" },
      ]);
      const response = await handleInteraction(
        adminCommand("subscriptions"),
        deps,
      );
      expect(routes.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { guildId: "g1" } }),
      );
      expect(content(response)).toBe(
        "• **deploy** → <#c1>\n• **job-failed** → <#c2>",
      );
    });

    it("sends a test message through the notifier", async () => {
      const { deps, notify } = setup();
      const response = await handleInteraction(
        adminCommand("subscriptions", { test: "deploy" }),
        deps,
      );
      expect(notify).toHaveBeenCalledWith("deploy", expect.anything());
      expect(content(response)).toBe("Sent to 2 channels.");
    });

    it("rejects a test of an unknown event", async () => {
      const { deps, notify } = setup();
      const response = await handleInteraction(
        adminCommand("subscriptions", { test: "nope" }),
        deps,
      );
      expect(notify).not.toHaveBeenCalled();
      expect(content(response)).toContain("Pick an event");
    });

    it("no longer answers /notify, which re-registering removes", async () => {
      const { deps, routes } = setup();
      const response = await handleInteraction(adminCommand("notify"), deps);
      expect(content(response)).toBe("Unknown command.");
      expect(routes.findMany).not.toHaveBeenCalled();
    });
  });
});
