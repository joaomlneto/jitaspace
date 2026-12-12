import { beforeAll, describe, expect, it, jest } from "@jest/globals";

import type { JobContext } from "../core";
import type * as ChangeLog from "../helpers/changeLog";
import type * as Job from "../jobs/scrape/esi/trackPublicStructures";

// @swc/jest doesn't hoist jest.mock, so the mocks are declared first and the
// job is imported lazily in beforeAll.
const prisma = { marker: "prisma" };
const esiResponse = { data: [], headers: {} };
const getUniverseStructures = jest.fn((..._args: unknown[]) =>
  Promise.resolve(esiResponse),
);
jest.mock("@jitaspace/esi-client", () => ({ getUniverseStructures }));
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
  job = await import("../jobs/scrape/esi/trackPublicStructures");
  changeLog = jest.requireActual<typeof ChangeLog>("../helpers/changeLog.ts");
});

describe("esi-track-public-structures", () => {
  it("runs hourly, one at a time", () => {
    expect(job.trackPublicStructures.id).toBe("esi-track-public-structures");
    expect(job.trackPublicStructures.trigger).toEqual({
      type: "cron",
      cron: "TZ=UTC 0 * * * *",
    });
    expect(job.trackPublicStructures.singleton).toBe(true);
  });

  it("hands ESI's response to the change log", async () => {
    const logger = { info: jest.fn(), warn: jest.fn() };
    const result = await job.trackPublicStructures.handler({
      payload: {},
      logger,
    } as unknown as JobContext<Record<string, never>>);

    expect(result).toEqual({ stats: { polled: esiResponse } });
    expect(trackChangeLog).toHaveBeenCalledWith(
      prisma,
      job.PUBLIC_STRUCTURES,
      expect.any(Function),
      logger,
    );
    expect(getUniverseStructures).toHaveBeenCalledWith(undefined, undefined, {
      signal: expect.any(AbortSignal),
    });
  });

  it("reads ESI's response into rows", () => {
    expect(
      changeLog.parseChangeLogEntries(
        job.PUBLIC_STRUCTURES,
        [1035768592387, 1054645155845],
      ),
    ).toEqual(
      new Map([
        ["[1035768592387]", "[]"],
        ["[1054645155845]", "[]"],
      ]),
    );
    const parse = (response: unknown) =>
      changeLog.parseChangeLogEntries(job.PUBLIC_STRUCTURES, response);
    expect(parse({ error: "Timeout contacting tranquility" })).toBeNull();
    expect(parse(["1035768592387"])).toBeNull();
  });
});
