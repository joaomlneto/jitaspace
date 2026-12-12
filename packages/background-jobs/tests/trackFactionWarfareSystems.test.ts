import { beforeAll, describe, expect, it, jest } from "@jest/globals";

import type { JobContext } from "../core";
import type * as ChangeLog from "../helpers/changeLog";
import type * as Job from "../jobs/scrape/esi/trackFactionWarfareSystems";

// @swc/jest doesn't hoist jest.mock, so the mocks are declared first and the
// job is imported lazily in beforeAll.
const prisma = { marker: "prisma" };
const esiResponse = { data: [], headers: {} };
const getFwSystems = jest.fn((..._args: unknown[]) =>
  Promise.resolve(esiResponse),
);
jest.mock("@jitaspace/esi-client", () => ({ getFwSystems }));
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
  job = await import("../jobs/scrape/esi/trackFactionWarfareSystems");
  changeLog = jest.requireActual<typeof ChangeLog>("../helpers/changeLog.ts");
});

describe("esi-track-faction-warfare-systems", () => {
  it("runs hourly, one at a time", () => {
    expect(job.trackFactionWarfareSystems.id).toBe(
      "esi-track-faction-warfare-systems",
    );
    expect(job.trackFactionWarfareSystems.trigger).toEqual({
      type: "cron",
      cron: "TZ=UTC 10 * * * *",
    });
    expect(job.trackFactionWarfareSystems.singleton).toBe(true);
  });

  it("hands ESI's response to the change log", async () => {
    const logger = { info: jest.fn(), warn: jest.fn() };
    const result = await job.trackFactionWarfareSystems.handler({
      payload: {},
      logger,
    } as unknown as JobContext<Record<string, never>>);

    expect(result).toEqual({ stats: { polled: esiResponse } });
    expect(trackChangeLog).toHaveBeenCalledWith(
      prisma,
      job.FACTION_WARFARE_SYSTEMS,
      expect.any(Function),
      logger,
    );
    expect(getFwSystems).toHaveBeenCalledWith(undefined, {
      signal: expect.any(AbortSignal),
    });
  });

  it("reads ESI's response into rows", () => {
    expect(
      changeLog.parseChangeLogEntries(job.FACTION_WARFARE_SYSTEMS, [
        {
          contested: "uncontested",
          occupier_faction_id: 500003,
          owner_faction_id: 500003,
          solar_system_id: 30002957,
          victory_points: 0,
          victory_points_threshold: 75000,
        },
        { solar_system_id: 30002958 },
      ]),
    ).toEqual(
      new Map([
        ["[30002957]", '[500003,500003,"uncontested",0,75000]'],
        ["[30002958]", "[null,null,null,null,null]"],
      ]),
    );
  });
});
