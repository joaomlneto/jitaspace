import { beforeAll, describe, expect, it, jest } from "@jest/globals";

import type { JobContext } from "../core";
import type * as ChangeLog from "../helpers/changeLog";
import type * as Job from "../jobs/scrape/esi/trackFactionWarfareFactionLeaderboard";

// @swc/jest doesn't hoist jest.mock, so the mocks are declared first and the
// job is imported lazily in beforeAll.
const prisma = { marker: "prisma" };
const esiResponse = { data: [], headers: {} };
const getFwLeaderboards = jest.fn((..._args: unknown[]) =>
  Promise.resolve(esiResponse),
);
jest.mock("@jitaspace/esi-client", () => ({ getFwLeaderboards }));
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
  job =
    await import("../jobs/scrape/esi/trackFactionWarfareFactionLeaderboard");
  changeLog = jest.requireActual<typeof ChangeLog>("../helpers/changeLog.ts");
});

describe("esi-track-faction-warfare-faction-leaderboard", () => {
  it("runs hourly, one at a time", () => {
    expect(job.trackFactionWarfareFactionLeaderboard.id).toBe(
      "esi-track-faction-warfare-faction-leaderboard",
    );
    expect(job.trackFactionWarfareFactionLeaderboard.trigger).toEqual({
      type: "cron",
      cron: "TZ=UTC 30 * * * *",
    });
    expect(job.trackFactionWarfareFactionLeaderboard.singleton).toBe(true);
  });

  it("hands ESI's response to the change log", async () => {
    const logger = { info: jest.fn(), warn: jest.fn() };
    const result = await job.trackFactionWarfareFactionLeaderboard.handler({
      payload: {},
      logger,
    } as unknown as JobContext<Record<string, never>>);

    expect(result).toEqual({ stats: { polled: esiResponse } });
    expect(trackChangeLog).toHaveBeenCalledWith(
      prisma,
      job.FACTION_WARFARE_FACTION_LEADERBOARD,
      expect.any(Function),
      logger,
    );
    expect(getFwLeaderboards).toHaveBeenCalledWith(undefined, {
      signal: expect.any(AbortSignal),
    });
  });

  it("reads ESI's response into rows", () => {
    expect(
      changeLog.parseChangeLogEntries(job.FACTION_WARFARE_FACTION_LEADERBOARD, {
        kills: {
          active_total: [{ amount: 16774, faction_id: 500001 }],
          last_week: [
            { amount: 155, faction_id: 500004 },
            { amount: 90, faction_id: 500001 },
          ],
          yesterday: [],
        },
        victory_points: {
          active_total: [{ amount: 4884666, faction_id: 500001 }],
          last_week: [],
          yesterday: [{ amount: 12766, faction_id: 500004 }],
        },
      }),
    ).toEqual(
      new Map([
        ['["kills","active_total",500001]', "[16774]"],
        ['["kills","last_week",500004]', "[155]"],
        ['["kills","last_week",500001]', "[90]"],
        ['["victory_points","active_total",500001]', "[4884666]"],
        ['["victory_points","yesterday",500004]', "[12766]"],
      ]),
    );
    const parse = (response: unknown) =>
      changeLog.parseChangeLogEntries(
        job.FACTION_WARFARE_FACTION_LEADERBOARD,
        response,
      );
    const lists = { active_total: [], last_week: [], yesterday: [] };
    expect(parse({ kills: lists, victory_points: lists })).toEqual(new Map());
    expect(parse({ error: "Timeout contacting tranquility" })).toBeNull();
    expect(parse([])).toBeNull();
    expect(
      parse({ kills: lists, victory_points: { yesterday: [] } }),
    ).toBeNull();
    expect(
      parse({ kills: { ...lists, yesterday: [null] }, victory_points: lists }),
    ).toBeNull();
  });
});
