/**
 * @jest-environment node
 */
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type * as CdnPurgeModule from "../lib/cdnPurge";

const mockAfter = jest.fn<(callback: () => Promise<void>) => void>();
jest.mock("next/server", () => ({
  after: (callback: () => Promise<void>) => mockAfter(callback),
}));

const mockCaptureException = jest.fn();
jest.mock("@sentry/nextjs", () => ({
  captureException: (error: unknown) => mockCaptureException(error),
}));

const mockEnv: {
  NODE_ENV?: string;
  CLOUDFLARE_ZONE_ID?: string;
  CLOUDFLARE_API_TOKEN?: string;
} = {};
jest.mock("~/env", () => ({ env: mockEnv }));

// Loaded lazily, after the mocks above are registered: @swc/jest does not hoist
// jest.mock above a top-level import.
const {
  isCdnPurgeEnabled,
  PURGE_AFTER_START_DELAY_MS,
  purgeCdnAfterResponse,
  purgeCdnAfterStart,
} = require("../lib/cdnPurge") as typeof CdnPurgeModule;

const mockFetch = jest.fn<typeof fetch>();
const realFetch = globalThis.fetch;

const accepted = () => Response.json({ success: true, errors: [] });

beforeEach(() => {
  mockAfter.mockReset();
  mockCaptureException.mockReset();
  mockFetch.mockReset();
  globalThis.fetch = mockFetch;
  mockEnv.NODE_ENV = "production";
  mockEnv.CLOUDFLARE_ZONE_ID = "zone123";
  mockEnv.CLOUDFLARE_API_TOKEN = "token456";
});

afterEach(() => {
  globalThis.fetch = realFetch;
  jest.useRealTimers();
});

const sentBody = () =>
  JSON.parse(mockFetch.mock.calls[0]?.[1]?.body as string) as unknown;

describe("isCdnPurgeEnabled", () => {
  it("is on with a configured CDN and off without (Vercel)", () => {
    expect(isCdnPurgeEnabled()).toBe(true);
    mockEnv.CLOUDFLARE_API_TOKEN = undefined;
    expect(isCdnPurgeEnabled()).toBe(false);
  });
});

describe("purgeCdnAfterResponse", () => {
  it("schedules nothing when no CDN is configured", () => {
    mockEnv.CLOUDFLARE_ZONE_ID = undefined;

    purgeCdnAfterResponse({ wholeSite: true });

    expect(mockAfter).not.toHaveBeenCalled();
  });

  it("purges the site's host once the response is out", async () => {
    mockFetch.mockResolvedValue(accepted());

    purgeCdnAfterResponse({ pathPrefixes: ["/alliance/7"] });

    expect(mockFetch).not.toHaveBeenCalled();
    expect(mockAfter).toHaveBeenCalledTimes(1);
    await mockAfter.mock.calls[0]?.[0]();
    // The site URL defaults to production's when NEXT_PUBLIC_SITE_URL is unset.
    expect(sentBody()).toEqual({ prefixes: ["www.jita.space/alliance/7"] });
  });

  it("reports a failed purge instead of throwing", async () => {
    mockFetch.mockRejectedValue(new Error("network down"));
    jest.spyOn(console, "error").mockImplementation(() => undefined);

    purgeCdnAfterResponse({ wholeSite: true });
    await mockAfter.mock.calls[0]?.[0]();

    expect(mockCaptureException).toHaveBeenCalledWith(
      new Error("network down"),
    );
  });
});

describe("purgeCdnAfterStart", () => {
  it("purges the whole site once a rolling deploy has had time to finish", async () => {
    jest.useFakeTimers();
    mockFetch.mockResolvedValue(accepted());

    purgeCdnAfterStart();

    jest.advanceTimersByTime(PURGE_AFTER_START_DELAY_MS - 1);
    expect(mockFetch).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(sentBody()).toEqual({ hosts: ["www.jita.space"] });
  });

  it("does not purge from a development server or without a CDN", () => {
    jest.useFakeTimers();
    mockEnv.NODE_ENV = "development";
    purgeCdnAfterStart();
    mockEnv.NODE_ENV = "production";
    mockEnv.CLOUDFLARE_ZONE_ID = undefined;
    purgeCdnAfterStart();

    jest.runAllTimers();

    expect(mockFetch).not.toHaveBeenCalled();
  });
});
