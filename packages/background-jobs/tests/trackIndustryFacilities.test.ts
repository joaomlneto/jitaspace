import { beforeAll, describe, expect, it, jest } from "@jest/globals";

import type { JobContext } from "../core";
import type * as ChangeLog from "../helpers/changeLog";
import type * as Job from "../jobs/scrape/esi/trackIndustryFacilities";

// @swc/jest doesn't hoist jest.mock, so the mocks are declared first and the
// job is imported lazily in beforeAll.
const prisma = { marker: "prisma" };
const esiResponse = { data: [], headers: {} };
const getIndustryFacilities = jest.fn((..._args: unknown[]) =>
  Promise.resolve(esiResponse),
);
jest.mock("@jitaspace/esi-client", () => ({ getIndustryFacilities }));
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
  job = await import("../jobs/scrape/esi/trackIndustryFacilities");
  changeLog = jest.requireActual<typeof ChangeLog>("../helpers/changeLog.ts");
});

describe("esi-track-industry-facilities", () => {
  it("runs hourly, one at a time", () => {
    expect(job.trackIndustryFacilities.id).toBe(
      "esi-track-industry-facilities",
    );
    expect(job.trackIndustryFacilities.trigger).toEqual({
      type: "cron",
      cron: "TZ=UTC 40 * * * *",
    });
    expect(job.trackIndustryFacilities.singleton).toBe(true);
  });

  it("hands ESI's response to the change log", async () => {
    const logger = { info: jest.fn(), warn: jest.fn() };
    const result = await job.trackIndustryFacilities.handler({
      payload: {},
      logger,
    } as unknown as JobContext<Record<string, never>>);

    expect(result).toEqual({ stats: { polled: esiResponse } });
    expect(trackChangeLog).toHaveBeenCalledWith(
      prisma,
      job.INDUSTRY_FACILITIES,
      expect.any(Function),
      logger,
    );
    expect(getIndustryFacilities).toHaveBeenCalledWith(undefined, {
      signal: expect.any(AbortSignal),
    });
  });

  it("reads ESI's response into rows", () => {
    expect(
      changeLog.parseChangeLogEntries(job.INDUSTRY_FACILITIES, [
        {
          facility_id: 60012544,
          owner_id: 1000126,
          region_id: 10000001,
          solar_system_id: 30000032,
          tax: 0.1,
          type_id: 2502,
        },
        {
          facility_id: 60012547,
          owner_id: 1000126,
          region_id: 10000001,
          solar_system_id: 30000032,
          type_id: 2502,
        },
      ]),
    ).toEqual(
      new Map([
        ["[60012544]", "[1000126,10000001,30000032,2502,0.1]"],
        ["[60012547]", "[1000126,10000001,30000032,2502,null]"],
      ]),
    );
  });
});
