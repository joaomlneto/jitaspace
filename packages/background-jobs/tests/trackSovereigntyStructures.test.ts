import { beforeAll, describe, expect, it, jest } from "@jest/globals";

import type { JobContext } from "../core";
import type * as ChangeLog from "../helpers/changeLog";
import type * as Job from "../jobs/scrape/esi/trackSovereigntyStructures";

// @swc/jest doesn't hoist jest.mock, so the mocks are declared first and the
// job is imported lazily in beforeAll.
const prisma = { marker: "prisma" };
const esiResponse = { data: [], headers: {} };
const client = jest.fn((..._args: unknown[]) => Promise.resolve(esiResponse));
jest.mock("@jitaspace/esi-client", () => ({ client }));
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
  job = await import("../jobs/scrape/esi/trackSovereigntyStructures");
  changeLog = jest.requireActual<typeof ChangeLog>("../helpers/changeLog.ts");
});

describe("esi-track-sovereignty-structures", () => {
  it("runs hourly, one at a time", () => {
    expect(job.trackSovereigntyStructures.id).toBe(
      "esi-track-sovereignty-structures",
    );
    expect(job.trackSovereigntyStructures.trigger).toEqual({
      type: "cron",
      cron: "TZ=UTC 45 * * * *",
    });
    expect(job.trackSovereigntyStructures.singleton).toBe(true);
  });

  it("hands ESI's response to the change log", async () => {
    const logger = { info: jest.fn(), warn: jest.fn() };
    const result = await job.trackSovereigntyStructures.handler({
      payload: {},
      logger,
    } as unknown as JobContext<Record<string, never>>);

    expect(result).toEqual({ stats: { polled: esiResponse } });
    expect(trackChangeLog).toHaveBeenCalledWith(
      prisma,
      job.SOVEREIGNTY_STRUCTURES,
      expect.any(Function),
      logger,
    );
    expect(client).toHaveBeenCalledWith({
      method: "GET",
      url: "https://esi.evetech.net/sovereignty/structures",
      signal: expect.any(AbortSignal),
    });
  });

  it("reads ESI's response into rows", () => {
    expect(
      changeLog.parseChangeLogEntries(job.SOVEREIGNTY_STRUCTURES, [
        {
          structure_id: 1034510825648,
          structure_type_id: 32458,
          solar_system_id: 30000208,
          alliance_id: 99003581,
          vulnerability_occupancy_level: 6,
          vulnerable_start_time: "2026-12-13T09:30:00Z",
          vulnerable_end_time: "2026-12-13T12:30:00Z",
        },
        {
          structure_id: 1034510825649,
          structure_type_id: 32226,
          solar_system_id: 30000209,
          alliance_id: 99003581,
        },
      ]),
    ).toEqual(
      new Map([
        [
          "[1034510825648]",
          '[32458,30000208,99003581,6,"2026-12-13T09:30:00.000Z","2026-12-13T12:30:00.000Z"]',
        ],
        ["[1034510825649]", "[32226,30000209,99003581,null,null,null]"],
      ]),
    );
  });
});
