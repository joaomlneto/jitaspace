import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type * as DiscordModule from "../discord";

// @swc/jest does not hoist jest.mock, so the module under test is required
// after these are registered (and afresh per test: it caches its notifier).
const mockEnv: { DISCORD_BOT_TOKEN?: string } = {};
jest.mock("../env", () => ({ env: mockEnv }));

const mockFindMany = jest.fn<(args: unknown) => Promise<unknown[]>>();
jest.mock("../db", () => ({
  prisma: {
    discordNotificationRoute: { findMany: mockFindMany, deleteMany: jest.fn() },
  },
}));

const mockSet =
  jest.fn<(key: string, value: string, options: unknown) => Promise<unknown>>();
const mockDel = jest.fn<(key: string) => Promise<number>>();
const mockGetRedis = jest.fn(() =>
  Promise.resolve({ set: mockSet, del: mockDel }),
);
jest.mock("../kv", () => ({ getRedis: mockGetRedis }));

const fetchMock = jest.fn<typeof fetch>();
const realFetch = globalThis.fetch;

const load = () => {
  let mod: typeof DiscordModule | undefined;
  jest.isolateModules(() => {
    mod = require("../discord") as typeof DiscordModule;
  });
  return mod!;
};

const postedChannels = () =>
  fetchMock.mock.calls.map(
    ([url]) => /channels\/([^/]+)\/messages/.exec(url as string)?.[1],
  );

beforeEach(() => {
  mockEnv.DISCORD_BOT_TOKEN = "token";
  mockFindMany.mockReset().mockResolvedValue([{ channelId: "c1" }]);
  mockSet.mockReset().mockResolvedValue("OK");
  mockDel.mockReset().mockResolvedValue(1);
  mockGetRedis.mockClear();
  fetchMock.mockReset();
  fetchMock.mockImplementation(() =>
    Promise.resolve(Response.json({ id: "m" })),
  );
  globalThis.fetch = fetchMock;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("notifyJobFailed", () => {
  const failure = { taskId: "esi-update-wars", runId: "run_1", error: "boom" };

  it("posts to the channels routed to job-failed", async () => {
    await load().notifyJobFailed(failure);
    expect(mockFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { event: "job-failed" } }),
    );
    expect(postedChannels()).toEqual(["c1"]);
  });

  it("posts a failing task at most once an hour", async () => {
    mockSet.mockResolvedValue(null);
    await load().notifyJobFailed(failure);
    expect(mockSet).toHaveBeenCalledWith(
      "discord:job-failed:esi-update-wars",
      expect.any(String),
      { condition: "NX", expiration: { type: "EX", value: 3600 } },
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lets the next failure try again when the post reached nobody", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(Response.json({ message: "boom" }, { status: 500 })),
    );
    const warn = jest
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    await load().notifyJobFailed(failure);
    expect(mockDel).toHaveBeenCalledWith("discord:job-failed:esi-update-wars");
    warn.mockRestore();
  });

  it("lets the next failure try again when no channel is subscribed", async () => {
    mockFindMany.mockResolvedValue([]);
    await load().notifyJobFailed(failure);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockDel).toHaveBeenCalledWith("discord:job-failed:esi-update-wars");
  });

  it("keeps the hour's quiet once the post went out", async () => {
    await load().notifyJobFailed(failure);
    expect(mockDel).not.toHaveBeenCalled();
  });

  it("still posts when Redis is unavailable", async () => {
    mockGetRedis.mockRejectedValueOnce(new Error("redis down"));
    const warn = jest
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    await load().notifyJobFailed(failure);
    expect(postedChannels()).toEqual(["c1"]);
    warn.mockRestore();
  });

  it("does nothing without a bot token", async () => {
    mockEnv.DISCORD_BOT_TOKEN = undefined;
    await load().notifyJobFailed(failure);
    expect(mockSet).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("postUpdateCard", () => {
  it("posts the scraper's status to killmail-scrape", async () => {
    await load().postUpdateCard({ status: "idle", summary: "Nothing new." });
    expect(mockFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { event: "killmail-scrape" } }),
    );
    const body = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string) as {
      embeds: { title: string }[];
      allowed_mentions: unknown;
    };
    expect(body.embeds[0]?.title).toBe("scrapeRecentKills: Idle");
    expect(body.allowed_mentions).toEqual({ parse: [] });
  });
});
