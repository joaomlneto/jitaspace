/**
 * @jest-environment node
 */
import { beforeEach, describe, expect, it, jest } from "@jest/globals";

import type * as RouteModule from "../app/api/discord/interactions/route";
import type * as AnnounceModule from "../lib/announceDeploy";

const COMMIT = "b".repeat(40);
const PREVIOUS = "a".repeat(40);

const mockEnv: Record<string, string | undefined> = {};
jest.mock("~/env", () => ({ env: mockEnv }));

const mockNotify =
  jest.fn<(event: string, message: unknown) => Promise<unknown>>();
let mockBot: { rest: object; notify: typeof mockNotify } | null = null;
const mockReport = jest.fn();
jest.mock("~/lib/discord", () => ({
  getDiscordBot: () => mockBot,
  reportDiscordError: (...args: unknown[]) => mockReport(...args),
  discordAdminUserIds: new Set<string>(),
  siteUrl: "https://www.jita.space",
  REPO: "owner/repo",
  REPO_URL: "https://github.com/owner/repo",
}));

jest.mock("~/lib/db", () => ({ prisma: {} }));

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
};
jest.mock("~/lib/kv", () => ({ redis: mockRedis }));

const fetchMock = jest.fn<typeof fetch>();

const loadAnnounce = () =>
  require("../lib/announceDeploy") as typeof AnnounceModule;
const loadRoute = () =>
  require("../app/api/discord/interactions/route") as typeof RouteModule;

beforeEach(() => {
  for (const key of Object.keys(mockEnv)) delete mockEnv[key];
  Object.assign(mockEnv, {
    NODE_ENV: "production",
    DISCORD_ANNOUNCE_DEPLOYS: "1",
    DEPLOYED_COMMIT: COMMIT,
  });
  store.clear();
  mockRedis.set.mockClear();
  mockRedis.get.mockClear();
  mockNotify.mockReset().mockResolvedValue({ sent: 1, failed: 0, removed: 0 });
  mockBot = { rest: {}, notify: mockNotify };
  mockReport.mockReset();
  fetchMock.mockReset();
  globalThis.fetch = fetchMock;
});

describe("announceDeploy", () => {
  it("announces a commit once, however many servers start on it", async () => {
    const { announceDeploy } = loadAnnounce();
    await announceDeploy();
    await announceDeploy();
    expect(mockNotify).toHaveBeenCalledTimes(1);
    expect(mockNotify).toHaveBeenCalledWith("deploy", expect.anything());
    expect(store.get("discord:deploy:last")).toBe(COMMIT);
  });

  it("lists the commits since the last announced one", async () => {
    store.set("discord:deploy:last", PREVIOUS);
    fetchMock.mockResolvedValue(
      Response.json({
        commits: [
          { sha: "c".repeat(40), commit: { message: "feat: x\n\nbody" } },
        ],
      }),
    );
    await loadAnnounce().announceDeploy();
    expect(fetchMock.mock.calls[0]?.[0] as string).toBe(
      `https://api.github.com/repos/owner/repo/compare/${PREVIOUS}...${COMMIT}`,
    );
    const message = mockNotify.mock.calls[0]?.[1] as {
      embeds: { description: string }[];
    };
    expect(message.embeds[0]?.description).toContain("feat: x");
    expect(message.embeds[0]?.description).not.toContain("body");
  });

  it("still announces when GitHub cannot list the commits", async () => {
    store.set("discord:deploy:last", PREVIOUS);
    fetchMock.mockRejectedValue(new Error("offline"));
    await loadAnnounce().announceDeploy();
    expect(mockNotify).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["the deployment did not opt in", { DISCORD_ANNOUNCE_DEPLOYS: undefined }],
    ["the server is not a production build", { NODE_ENV: "development" }],
    ["the commit is unknown", { DEPLOYED_COMMIT: "" }],
  ])("stays quiet when %s", async (_, overrides) => {
    Object.assign(mockEnv, overrides);
    await loadAnnounce().announceDeploy();
    expect(mockRedis.set).not.toHaveBeenCalledWith(
      expect.stringContaining("announced"),
      expect.anything(),
      expect.anything(),
    );
    expect(mockNotify).not.toHaveBeenCalled();
  });

  it("reports rather than throws when Redis fails", async () => {
    mockRedis.set.mockRejectedValueOnce(new Error("redis down"));
    await expect(loadAnnounce().announceDeploy()).resolves.toBeUndefined();
    expect(mockReport).toHaveBeenCalled();
  });
});

describe("POST /api/discord/interactions", () => {
  const toHex = (buffer: ArrayBuffer) => Buffer.from(buffer).toString("hex");

  const signedRequest = async (body: string, tamper = false) => {
    const keys = await crypto.subtle.generateKey({ name: "Ed25519" }, true, [
      "sign",
      "verify",
    ]);
    mockEnv.DISCORD_PUBLIC_KEY = toHex(
      await crypto.subtle.exportKey("raw", keys.publicKey),
    );
    const timestamp = "1700000000";
    const signature = toHex(
      await crypto.subtle.sign(
        { name: "Ed25519" },
        keys.privateKey,
        new TextEncoder().encode(timestamp + body),
      ),
    );
    return new Request("https://www.jita.space/api/discord/interactions", {
      method: "POST",
      headers: {
        "x-signature-ed25519": signature,
        "x-signature-timestamp": timestamp,
      },
      body: tamper ? `${body} ` : body,
    });
  };

  it("answers Discord's ping", async () => {
    const response = await loadRoute().POST(await signedRequest('{"type":1}'));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ type: 1 });
  });

  it("rejects a request Discord did not sign", async () => {
    const response = await loadRoute().POST(
      await signedRequest('{"type":1}', true),
    );
    expect(response.status).toBe(401);
  });

  it("is absent until the bot is configured", async () => {
    mockBot = null;
    const response = await loadRoute().POST(await signedRequest('{"type":1}'));
    expect(response.status).toBe(404);
  });
});
