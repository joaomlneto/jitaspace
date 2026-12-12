import { beforeAll, describe, expect, it, jest } from "@jest/globals";

import type { JobContext } from "../core";
import type * as ChangeLog from "../helpers/changeLog";
import type * as Job from "../jobs/scrape/esi/trackFactionWarfareWars";

// @swc/jest doesn't hoist jest.mock, so the mocks are declared first and the
// job is imported lazily in beforeAll.
const prisma = { marker: "prisma" };
const esiResponse = { data: [], headers: {} };
const getFwWars = jest.fn((..._args: unknown[]) =>
  Promise.resolve(esiResponse),
);
jest.mock("@jitaspace/esi-client", () => ({ getFwWars }));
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
  job = await import("../jobs/scrape/esi/trackFactionWarfareWars");
  changeLog = jest.requireActual<typeof ChangeLog>("../helpers/changeLog.ts");
});

describe("esi-track-faction-warfare-wars", () => {
  it("runs hourly, one at a time", () => {
    expect(job.trackFactionWarfareWars.id).toBe(
      "esi-track-faction-warfare-wars",
    );
    expect(job.trackFactionWarfareWars.trigger).toEqual({
      type: "cron",
      cron: "TZ=UTC 20 * * * *",
    });
    expect(job.trackFactionWarfareWars.singleton).toBe(true);
  });

  it("hands ESI's response to the change log", async () => {
    const logger = { info: jest.fn(), warn: jest.fn() };
    const result = await job.trackFactionWarfareWars.handler({
      payload: {},
      logger,
    } as unknown as JobContext<Record<string, never>>);

    expect(result).toEqual({ stats: { polled: esiResponse } });
    expect(trackChangeLog).toHaveBeenCalledWith(
      prisma,
      job.FACTION_WARFARE_WARS,
      expect.any(Function),
      logger,
    );
    expect(getFwWars).toHaveBeenCalledWith(undefined, {
      signal: expect.any(AbortSignal),
    });
  });

  it("reads ESI's response into rows", () => {
    expect(
      changeLog.parseChangeLogEntries(job.FACTION_WARFARE_WARS, [
        { against_id: 500004, faction_id: 500001 },
        { against_id: 500001, faction_id: 500004 },
      ]),
    ).toEqual(
      new Map([
        ["[500001,500004]", "[]"],
        ["[500004,500001]", "[]"],
      ]),
    );
    expect(
      changeLog.parseChangeLogEntries(job.FACTION_WARFARE_WARS, [
        { faction_id: 500001 },
      ]),
    ).toBeNull();
  });
});
