import { beforeAll, describe, expect, it, jest } from "@jest/globals";

import type { JobContext } from "../core";
import type * as Job from "../jobs/scrape/esi/trackMarketPrices";

// @swc/jest doesn't hoist jest.mock, so the mocks are declared first and the
// job is imported lazily in beforeAll.
const prisma = { marker: "prisma" };
const esiResponse = { data: [], headers: {} };
const getMarketsPrices = jest.fn((..._args: unknown[]) =>
  Promise.resolve(esiResponse),
);
const trackChangeLog = jest.fn(
  async (
    _prisma: unknown,
    _store: unknown,
    pollEsi: () => Promise<unknown>,
    _logger: unknown,
  ) => ({ stats: { polled: await pollEsi() } }),
);
jest.mock("../db", () => ({ prisma }));
jest.mock("@jitaspace/esi-client", () => ({
  ...jest.requireActual<object>("@jitaspace/esi-client"),
  getMarketsPrices,
}));
jest.mock("../helpers/changeLog.ts", () => ({
  ...jest.requireActual<object>("../helpers/changeLog.ts"),
  trackChangeLog,
}));

let job: typeof Job;
beforeAll(async () => {
  job = await import("../jobs/scrape/esi/trackMarketPrices");
});

describe("esi-track-market-prices", () => {
  it("runs hourly, one at a time", () => {
    expect(job.trackMarketPrices.id).toBe("esi-track-market-prices");
    expect(job.trackMarketPrices.trigger).toEqual({
      type: "cron",
      cron: "TZ=UTC 35 * * * *",
    });
    expect(job.trackMarketPrices.singleton).toBe(true);
  });

  it("logs ESI's prices per type", async () => {
    const logger = { info: jest.fn(), warn: jest.fn() };
    const result = await job.trackMarketPrices.handler({
      payload: {},
      logger,
    } as unknown as JobContext<Record<string, never>>);

    expect(result).toEqual({ stats: { polled: esiResponse } });
    expect(trackChangeLog).toHaveBeenCalledWith(
      prisma,
      job.MARKET_PRICES,
      expect.any(Function),
      logger,
    );
    expect(getMarketsPrices).toHaveBeenCalledWith(undefined, {
      signal: expect.any(AbortSignal),
    });
    expect(job.MARKET_PRICES).toMatchObject({
      endpoint: "/markets/prices",
      archive: "markets-prices",
      table: "MarketPrice",
    });
  });
});
