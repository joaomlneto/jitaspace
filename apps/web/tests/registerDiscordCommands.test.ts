/**
 * @jest-environment node
 */
import { beforeEach, describe, expect, it, jest } from "@jest/globals";

import type * as RegisterModule from "../lib/registerDiscordCommands";

const mockEnv: Record<string, string | undefined> = {};
jest.mock("~/env", () => ({ env: mockEnv }));

const mockPutCommands = jest.fn(
  (_applicationId: string, commands: { name: string }[], _guildId?: string) =>
    Promise.resolve(commands.map(({ name }, i) => ({ id: String(i), name }))),
);
let mockBot: { rest: { putCommands: typeof mockPutCommands } } | null = null;
const mockReport = jest.fn();
jest.mock("~/lib/discord", () => ({
  getDiscordBot: () => mockBot,
  reportDiscordError: (...args: unknown[]) => mockReport(...args),
}));

const store = new Map<string, string>();
const mockRedis = {
  set: jest.fn(
    (key: string, value: string, options?: { condition?: string }) => {
      if (options?.condition === "NX" && store.has(key)) {
        return Promise.resolve(null);
      }
      store.set(key, value);
      return Promise.resolve("OK");
    },
  ),
  get: jest.fn((key: string) => Promise.resolve(store.get(key) ?? null)),
  del: jest.fn((key: string) => Promise.resolve(store.delete(key) ? 1 : 0)),
};
jest.mock("~/lib/kv", () => ({ redis: mockRedis }));

// Loaded after the mocks: `jest` from @jest/globals stops jest.mock hoisting.
const register = () =>
  (
    require("../lib/registerDiscordCommands") as typeof RegisterModule
  ).registerDiscordCommands();

beforeEach(() => {
  for (const key of Object.keys(mockEnv)) delete mockEnv[key];
  Object.assign(mockEnv, {
    NODE_ENV: "production",
    DISCORD_ANNOUNCE_DEPLOYS: "1",
    DISCORD_APPLICATION_ID: "111",
    DISCORD_GUILD_ID: "222",
  });
  store.clear();
  mockRedis.set.mockClear();
  mockRedis.get.mockClear();
  mockRedis.del.mockClear();
  mockPutCommands.mockClear();
  jest.restoreAllMocks();
  mockBot = { rest: { putCommands: mockPutCommands } };
  mockReport.mockReset();
});

describe("registerDiscordCommands", () => {
  it("registers the global and the admin server's commands once", async () => {
    jest.spyOn(console, "info").mockImplementation(() => undefined);
    await register();
    // A second server starting on the same commit, or a restart.
    await register();

    expect(mockPutCommands).toHaveBeenCalledTimes(2);
    expect(mockPutCommands).toHaveBeenCalledWith("111", expect.any(Array));
    expect(mockPutCommands).toHaveBeenCalledWith(
      "111",
      expect.any(Array),
      "222",
    );
  });

  it("registers again when the commands or their server change", async () => {
    jest.spyOn(console, "info").mockImplementation(() => undefined);
    await register();
    mockEnv.DISCORD_GUILD_ID = "333";
    await register();

    expect(mockPutCommands).toHaveBeenCalledTimes(4);
    expect(mockPutCommands).toHaveBeenLastCalledWith(
      "111",
      expect.any(Array),
      "333",
    );
  });

  it("leaves it to the server that claimed the registration", async () => {
    // Another server is registering these commands right now.
    const { commandsFingerprint } = await import("@jitaspace/discord");
    const fingerprint = commandsFingerprint({
      applicationId: "111",
      guildId: "222",
    });
    store.set(`discord:commands:registering:${fingerprint}`, "x");

    await register();

    expect(mockPutCommands).not.toHaveBeenCalled();
  });

  it.each([
    [
      "a deployment that did not opt in",
      { DISCORD_ANNOUNCE_DEPLOYS: undefined },
    ],
    ["outside production", { NODE_ENV: "development" }],
  ])("does nothing in %s", async (_label, overrides) => {
    Object.assign(mockEnv, overrides);

    await register();

    expect(mockPutCommands).not.toHaveBeenCalled();
    expect(mockRedis.get).not.toHaveBeenCalled();
  });

  it("does nothing without a bot token", async () => {
    mockBot = null;

    await register();

    expect(mockRedis.get).not.toHaveBeenCalled();
  });

  it("warns and skips without the application or server id", async () => {
    const warn = jest
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    delete mockEnv.DISCORD_GUILD_ID;

    await register();

    expect(mockPutCommands).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("DISCORD_GUILD_ID"),
    );
  });

  it("reports a failure and lets the next server try again", async () => {
    jest.spyOn(console, "info").mockImplementation(() => undefined);
    mockPutCommands.mockRejectedValueOnce(new Error("Discord is down"));

    await expect(register()).resolves.toBeUndefined();
    expect(mockReport).toHaveBeenCalledWith(new Error("Discord is down"));

    await register();
    expect(mockPutCommands).toHaveBeenCalledTimes(3);
  });
});
