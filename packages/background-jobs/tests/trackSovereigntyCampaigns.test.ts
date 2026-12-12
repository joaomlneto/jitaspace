import { beforeAll, describe, expect, it, jest } from "@jest/globals";

import type { JobContext } from "../core";
import type * as ChangeLog from "../helpers/changeLog";
import type * as Job from "../jobs/scrape/esi/trackSovereigntyCampaigns";

// @swc/jest doesn't hoist jest.mock, so the mocks are declared first and the
// job is imported lazily in beforeAll.
const prisma = { marker: "prisma" };
const esiResponse = { data: [], headers: {} };
const getSovereigntyCampaigns = jest.fn((..._args: unknown[]) =>
  Promise.resolve(esiResponse),
);
jest.mock("@jitaspace/esi-client", () => ({ getSovereigntyCampaigns }));
const trackChangeLog = jest.fn(
  async (
    _prisma: unknown,
    _store: unknown,
    pollEsi: () => Promise<unknown>,
    _logger: unknown,
  ) => ({ stats: { polled: await pollEsi() } }),
);
jest.mock("../db", () => ({ prisma }));
jest.mock("../helpers/changeLog.ts", () => ({
  ...jest.requireActual<typeof ChangeLog>("../helpers/changeLog.ts"),
  trackChangeLog,
}));

let job: typeof Job;
let changeLog: typeof ChangeLog;
beforeAll(async () => {
  job = await import("../jobs/scrape/esi/trackSovereigntyCampaigns");
  changeLog = jest.requireActual<typeof ChangeLog>("../helpers/changeLog.ts");
});

describe("esi-track-sovereignty-campaigns", () => {
  it("runs hourly, one at a time", () => {
    expect(job.trackSovereigntyCampaigns.id).toBe(
      "esi-track-sovereignty-campaigns",
    );
    expect(job.trackSovereigntyCampaigns.trigger).toEqual({
      type: "cron",
      cron: "TZ=UTC 50 * * * *",
    });
    expect(job.trackSovereigntyCampaigns.singleton).toBe(true);
  });

  it("hands ESI's response to the change log", async () => {
    const logger = { info: jest.fn(), warn: jest.fn() };
    const result = await job.trackSovereigntyCampaigns.handler({
      payload: {},
      logger,
    } as unknown as JobContext<Record<string, never>>);

    expect(result).toEqual({ stats: { polled: esiResponse } });
    expect(trackChangeLog).toHaveBeenCalledWith(
      prisma,
      job.SOVEREIGNTY_CAMPAIGNS,
      expect.any(Function),
      logger,
    );
    expect(getSovereigntyCampaigns).toHaveBeenCalledWith(undefined, {
      signal: expect.any(AbortSignal),
    });
  });

  it("reads ESI's response into rows", () => {
    expect(
      changeLog.parseChangeLogEntries(job.SOVEREIGNTY_CAMPAIGNS, [
        {
          campaign_id: 32833,
          attackers_score: 0.4,
          defender_score: 0.6,
          constellation_id: 20000125,
          defender_id: 1695357456,
          event_type: "ihub_defense",
          solar_system_id: 30000856,
          start_time: "2026-12-12T17:07:20Z",
          structure_id: 1018253388776,
        },
        {
          campaign_id: 32834,
          constellation_id: 20000125,
          event_type: "station_freeport",
          solar_system_id: 30000856,
          start_time: "2026-12-12T18:00:00Z",
          structure_id: 61000854,
          participants: [{ alliance_id: 99000001, score: 0.2 }],
        },
      ]),
    ).toEqual(
      new Map([
        [
          "[32833]",
          '["ihub_defense",1018253388776,30000856,20000125,1695357456,"2026-12-12T17:07:20.000Z",0.4,0.6]',
        ],
        [
          "[32834]",
          '["station_freeport",61000854,30000856,20000125,null,"2026-12-12T18:00:00.000Z",null,null]',
        ],
      ]),
    );
  });
});
