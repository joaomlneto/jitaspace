import { describe, expect, it, jest } from "@jest/globals";

import type { RoutesDb } from "../notify";
import type { DiscordRest } from "../rest";
import { createNotifier, deliveredNowhere } from "../notify";
import { DiscordApiError } from "../rest";

const setup = (channelIds: string[]) => {
  const findMany = jest.fn((_args: unknown) =>
    Promise.resolve(channelIds.map((channelId) => ({ channelId }))),
  );
  const deleteMany = jest.fn((_args: unknown) => Promise.resolve({ count: 1 }));
  const db = {
    discordNotificationRoute: { findMany, deleteMany },
  } as unknown as RoutesDb;
  const createMessage = jest.fn((_channelId: string) =>
    Promise.resolve({ id: "m" }),
  );
  const rest = { createMessage } as unknown as DiscordRest;
  const onError = jest.fn();
  return {
    notify: createNotifier({ rest, db, onError }),
    findMany,
    deleteMany,
    createMessage,
    onError,
  };
};

describe("createNotifier", () => {
  it("posts to every channel routed to the event", async () => {
    const { notify, findMany, createMessage } = setup(["1", "2"]);
    const result = await notify("deploy", { content: "hi" });
    expect(findMany).toHaveBeenCalledWith({
      where: { event: "deploy" },
      select: { channelId: true },
    });
    expect(createMessage).toHaveBeenCalledTimes(2);
    expect(result).toEqual({
      sent: 2,
      failed: 0,
      removed: 0,
      lookupFailed: false,
    });
  });

  it("drops a route whose channel was deleted, and keeps going", async () => {
    const { notify, createMessage, deleteMany, onError } = setup([
      "gone",
      "ok",
    ]);
    createMessage.mockImplementation((channelId) =>
      channelId === "gone"
        ? Promise.reject(new DiscordApiError(404, 10003, "Unknown Channel"))
        : Promise.resolve({ id: "m" }),
    );
    const result = await notify("job-failed", { content: "x" });
    expect(result).toEqual({
      sent: 1,
      failed: 1,
      removed: 1,
      lookupFailed: false,
    });
    expect(deleteMany).toHaveBeenCalledWith({ where: { channelId: "gone" } });
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("keeps a route after a transient failure", async () => {
    const { notify, createMessage, deleteMany } = setup(["1"]);
    createMessage.mockRejectedValue(
      new DiscordApiError(500, undefined, "boom"),
    );
    const result = await notify("deploy", { content: "x" });
    expect(result).toEqual({
      sent: 0,
      failed: 1,
      removed: 0,
      lookupFailed: false,
    });
    expect(deleteMany).not.toHaveBeenCalled();
  });

  it("keeps a route the bot has lost access to, which can be temporary", async () => {
    const { notify, createMessage, deleteMany } = setup(["1"]);
    createMessage.mockRejectedValue(
      new DiscordApiError(403, 50001, "Missing Access"),
    );
    const result = await notify("deploy", { content: "x" });
    expect(result).toMatchObject({ sent: 0, failed: 1, removed: 0 });
    expect(deliveredNowhere(result)).toBe(true);
    expect(deleteMany).not.toHaveBeenCalled();
  });

  it("does not count an event nobody subscribed to as a failed delivery", async () => {
    const { notify } = setup([]);
    expect(deliveredNowhere(await notify("deploy", { content: "x" }))).toBe(
      false,
    );
  });

  it("never throws, even when the routes cannot be read", async () => {
    const { notify, findMany, onError } = setup([]);
    findMany.mockRejectedValue(new Error("database down"));
    await expect(notify("deploy", { content: "x" })).resolves.toEqual({
      sent: 0,
      failed: 0,
      removed: 0,
      lookupFailed: true,
    });
    expect(onError).toHaveBeenCalled();
  });
});
