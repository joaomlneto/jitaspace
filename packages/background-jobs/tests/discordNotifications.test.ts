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
const mockCount = jest.fn<(args: unknown) => Promise<number>>();
const mockIncursions = jest.fn<(args: unknown) => Promise<unknown[]>>();
const mockConstellations = jest.fn<(args: unknown) => Promise<unknown[]>>();
const mockSystems = jest.fn<(args: unknown) => Promise<unknown[]>>();
const mockFactions = jest.fn<(args: unknown) => Promise<unknown[]>>();
jest.mock("../db", () => ({
  prisma: {
    discordNotificationRoute: {
      findMany: mockFindMany,
      count: mockCount,
      deleteMany: jest.fn(),
    },
    incursion: { findMany: mockIncursions },
    constellation: { findMany: mockConstellations },
    solarSystem: { findMany: mockSystems },
    faction: { findMany: mockFactions },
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
  mockCount.mockReset().mockResolvedValue(1);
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
    const warn = jest
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    await load().notifyJobFailed(failure);
    expect(mockSet).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("without a bot token", () => {
  beforeEach(() => {
    mockEnv.DISCORD_BOT_TOKEN = undefined;
  });

  it("warns when a channel is subscribed to the event", async () => {
    mockCount.mockResolvedValue(2);
    const warn = jest
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    await expect(
      load().notifyDiscord("deploy", { content: "hi" }),
    ).resolves.toBeNull();
    expect(mockCount).toHaveBeenCalledWith({ where: { event: "deploy" } });
    expect(warn).toHaveBeenCalledWith(
      'Not posting "deploy" to Discord: 2 channels are subscribed, but DISCORD_BOT_TOKEN is not set',
    );
    expect(fetchMock).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("stays quiet when nothing is subscribed", async () => {
    mockCount.mockResolvedValue(0);
    const warn = jest
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    await load().notifyJobFailed({ taskId: "t", runId: "r", error: "e" });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("still warns, and never throws, when the lookup fails", async () => {
    mockCount.mockRejectedValue(new Error("db down"));
    const warn = jest
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    await expect(
      load().notifyIncursionChanges(
        [{ incursionId: 7, change: { kind: "ended" } }],
        new Date(),
      ),
    ).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith(
      'Not posting "incursion" to Discord: DISCORD_BOT_TOKEN is not set',
      expect.any(Error),
    );
    warn.mockRestore();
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

describe("notifyIncursionChanges", () => {
  const observedAt = new Date("2026-12-26T12:05:00Z");

  beforeEach(() => {
    mockIncursions.mockReset().mockResolvedValue([
      {
        incursionId: 7,
        constellationId: 20000197,
        factionId: 500019,
        stagingSolarSystemId: 30001354,
        state: "established",
        influence: 0.5,
        hasBoss: false,
        _count: { infestedSolarSystems: 6 },
      },
    ]);
    mockConstellations.mockReset().mockResolvedValue([
      {
        constellationId: 20000197,
        name: "Ihilakken",
        regionId: 10000016,
        region: { name: "Lonetrek" },
      },
    ]);
    mockSystems
      .mockReset()
      .mockResolvedValue([
        { solarSystemId: 30001354, name: "Kaaputenen", securityStatus: "0.62" },
      ]);
    mockFactions
      .mockReset()
      .mockResolvedValue([{ factionId: 500019, name: "Sansha's Nation" }]);
  });

  it("posts each change to the incursion event, with its names", async () => {
    await load().notifyIncursionChanges(
      [{ incursionId: 7, change: { kind: "spawned" } }],
      observedAt,
    );
    expect(mockFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { event: "incursion" } }),
    );
    const body = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string) as {
      embeds: { title: string; fields: { value: string }[] }[];
    };
    expect(body.embeds[0]?.title).toBe("Incursion spawned: Ihilakken");
    expect(body.embeds[0]?.fields.map((f) => f.value)).toContain(
      "Sansha's Nation",
    );
  });

  it("never throws when a lookup fails", async () => {
    mockIncursions.mockRejectedValueOnce(new Error("db down"));
    const warn = jest
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    await expect(
      load().notifyIncursionChanges(
        [{ incursionId: 7, change: { kind: "ended" } }],
        observedAt,
      ),
    ).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("reads nothing when there is nothing to post or no bot token", async () => {
    const warn = jest
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    await load().notifyIncursionChanges([], observedAt);
    mockEnv.DISCORD_BOT_TOKEN = undefined;
    await load().notifyIncursionChanges(
      [{ incursionId: 7, change: { kind: "ended" } }],
      observedAt,
    );
    expect(mockIncursions).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
