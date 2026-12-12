import { beforeAll, describe, expect, it, jest } from "@jest/globals";

import type { JobContext } from "../core";
import type * as ChangeLog from "../helpers/changeLog";
import type * as Job from "../jobs/scrape/esi/trackFactionWarfareStats";

// @swc/jest doesn't hoist jest.mock, so the mocks are declared first and the
// job is imported lazily in beforeAll.
const prisma = { marker: "prisma" };
const esiResponse = { data: [], headers: {} };
const getFwStats = jest.fn((..._args: unknown[]) =>
  Promise.resolve(esiResponse),
);
jest.mock("@jitaspace/esi-client", () => ({ getFwStats }));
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
  job = await import("../jobs/scrape/esi/trackFactionWarfareStats");
  changeLog = jest.requireActual<typeof ChangeLog>("../helpers/changeLog.ts");
});

describe("esi-track-faction-warfare-stats", () => {
  it("runs hourly, one at a time", () => {
    expect(job.trackFactionWarfareStats.id).toBe(
      "esi-track-faction-warfare-stats",
    );
    expect(job.trackFactionWarfareStats.trigger).toEqual({
      type: "cron",
      cron: "TZ=UTC 15 * * * *",
    });
    expect(job.trackFactionWarfareStats.singleton).toBe(true);
  });

  it("hands ESI's response to the change log", async () => {
    const logger = { info: jest.fn(), warn: jest.fn() };
    const result = await job.trackFactionWarfareStats.handler({
      payload: {},
      logger,
    } as unknown as JobContext<Record<string, never>>);

    expect(result).toEqual({ stats: { polled: esiResponse } });
    expect(trackChangeLog).toHaveBeenCalledWith(
      prisma,
      job.FACTION_WARFARE_STATS,
      expect.any(Function),
      logger,
    );
    expect(getFwStats).toHaveBeenCalledWith(undefined, {
      signal: expect.any(AbortSignal),
    });
  });

  it("reads ESI's response into rows", () => {
    expect(
      changeLog.parseChangeLogEntries(job.FACTION_WARFARE_STATS, [
        {
          faction_id: 500001,
          kills: { last_week: 1984, total: 1354657, yesterday: 313 },
          pilots: 57450,
          systems_controlled: 63,
          victory_points: {
            last_week: 1015419,
            total: 227411056,
            yesterday: 122467,
          },
        },
        { faction_id: 500002, pilots: 1 },
      ]),
    ).toEqual(
      new Map([
        ["[500001]", "[57450,63,313,1984,1354657,122467,1015419,227411056]"],
        ["[500002]", "[1,null,null,null,null,null,null,null]"],
      ]),
    );
  });
});
