import {
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type { JobContext } from "../core";
import type * as ChangeLog from "../helpers/changeLog";
import type * as Progress from "../helpers/militaryCampaignProgress";
import type * as Job from "../jobs/scrape/esi/trackMilitaryCampaigns";

// @swc/jest doesn't hoist jest.mock, so the mocks are declared first and the
// modules under test are imported lazily in beforeAll.
const prisma = { marker: "prisma" };
const CAMPAIGN = "567c276c-f4cc-4019-8e76-354f5e33b168";
const OTHER = "7519d7db-1e95-4d0e-bbbe-c47cd47de3c0";
const objective = (id: string, progress: number) => ({
  id,
  state: "Active",
  progress,
  participants: { total: 2251, committed: 1715, contributors: 640 },
  last_modified: "2026-12-12T12:21:58.928Z",
  started: "2026-11-10T11:00:46.187Z",
});

const getMilitaryCampaignsListing = jest.fn((..._args: unknown[]) =>
  Promise.resolve({
    data: {
      campaigns: [
        {
          id: CAMPAIGN,
          state: "Active",
          progress: 2,
          started: "2026-11-10T11:00:46.036Z",
        },
        {
          id: OTHER,
          state: "Completed",
          progress: 30,
          started: "2026-06-09T11:00:09.069Z",
          finished: "2026-09-16T10:24:53.154Z",
        },
      ],
    },
    headers: { "last-modified": "Sat, 12 Dec 2026 13:44:06 GMT" },
  }),
);
const getMilitaryCampaignsObjectivesListing = jest.fn(
  (campaignId: string, params: { after: string }, ..._rest: unknown[]) => {
    const pages: Record<string, unknown> = {
      [`${CAMPAIGN}:0`]: {
        objectives: [objective("a", 1), objective("b", 2)],
        cursor: { before: "x", after: "page-2" },
      },
      [`${CAMPAIGN}:page-2`]: {
        objectives: [objective("c", 3)],
        cursor: { before: "y", after: "page-3" },
      },
      [`${CAMPAIGN}:page-3`]: { objectives: [] },
      [`${OTHER}:0`]: { objectives: [] },
    };
    return Promise.resolve({ data: pages[`${campaignId}:${params.after}`] });
  },
);
const trackChangeLog = jest.fn(
  async (
    _prisma: unknown,
    store: { table: string },
    pollEsi: () => Promise<unknown>,
    _logger: unknown,
  ) => ({ stats: { table: store.table, polled: await pollEsi() } }),
);
jest.mock("../db", () => ({ prisma }));
jest.mock("@jitaspace/esi-client", () => ({
  getMilitaryCampaignsListing,
  getMilitaryCampaignsObjectivesListing,
}));
jest.mock("../helpers/changeLog.ts", () => ({
  ...jest.requireActual<typeof ChangeLog>("../helpers/changeLog.ts"),
  trackChangeLog,
}));

let job: typeof Job;
let progress: typeof Progress;
let changeLog: typeof ChangeLog;
beforeAll(async () => {
  job = await import("../jobs/scrape/esi/trackMilitaryCampaigns");
  progress = await import("../helpers/militaryCampaignProgress");
  changeLog = jest.requireActual<typeof ChangeLog>("../helpers/changeLog.ts");
});
beforeEach(() => {
  jest.clearAllMocks();
});

describe("fetchMilitaryCampaigns", () => {
  it("gathers each campaign's objectives, page by page", async () => {
    const { data, headers } = await progress.fetchMilitaryCampaigns(1000);
    expect(headers).toEqual({
      "last-modified": "Sat, 12 Dec 2026 13:44:06 GMT",
    });
    expect(data).toMatchObject({
      [CAMPAIGN]: {
        id: CAMPAIGN,
        progress: 2,
        objectives: {
          a: { progress: 1 },
          b: { progress: 2 },
          c: { progress: 3 },
        },
      },
      [OTHER]: { id: OTHER, objectives: {} },
    });
    expect(
      getMilitaryCampaignsObjectivesListing.mock.calls.map(
        ([id, params]) => `${id}:${params.after}`,
      ),
    ).toEqual([
      `${CAMPAIGN}:0`,
      `${CAMPAIGN}:page-2`,
      `${CAMPAIGN}:page-3`,
      `${OTHER}:0`,
    ]);
  });
});

describe("esi-track-military-campaigns", () => {
  it("runs hourly, one at a time", () => {
    expect(job.trackMilitaryCampaigns.id).toBe("esi-track-military-campaigns");
    expect(job.trackMilitaryCampaigns.trigger).toEqual({
      type: "cron",
      cron: "TZ=UTC 12 * * * *",
    });
    expect(job.trackMilitaryCampaigns.singleton).toBe(true);
  });

  it("keeps both logs from one reading of ESI", async () => {
    const logger = { info: jest.fn(), warn: jest.fn() };
    const result = (await job.trackMilitaryCampaigns.handler({
      payload: {},
      logger,
    } as unknown as JobContext<Record<string, never>>)) as {
      stats: Record<string, { table: string; polled: unknown }>;
    };

    expect(result.stats.campaigns?.table).toBe("MilitaryCampaignState");
    expect(result.stats.objectives?.table).toBe(
      "MilitaryCampaignObjectiveState",
    );
    expect(result.stats.objectives?.polled).toBe(
      result.stats.campaigns?.polled,
    );
    expect(getMilitaryCampaignsListing).toHaveBeenCalledTimes(1);
    expect(trackChangeLog).toHaveBeenCalledWith(
      prisma,
      job.MILITARY_CAMPAIGN_STATES,
      expect.any(Function),
      logger,
    );
  });

  it("reads the document into campaign and objective rows", async () => {
    const { data } = await progress.fetchMilitaryCampaigns(1000);
    expect(
      changeLog.parseChangeLogEntries(job.MILITARY_CAMPAIGN_STATES, data),
    ).toEqual(
      new Map([
        [`["${CAMPAIGN}"]`, '["Active",2,"2026-11-10T11:00:46.036Z",null]'],
        [
          `["${OTHER}"]`,
          '["Completed",30,"2026-06-09T11:00:09.069Z","2026-09-16T10:24:53.154Z"]',
        ],
      ]),
    );
    const objectives = changeLog.parseChangeLogEntries(
      job.MILITARY_CAMPAIGN_OBJECTIVE_STATES,
      data,
    );
    expect([...(objectives ?? [])]).toEqual([
      [
        `["${CAMPAIGN}","a"]`,
        '["Active",1,2251,1715,640,"2026-12-12T12:21:58.928Z","2026-11-10T11:00:46.187Z",null]',
      ],
      [`["${CAMPAIGN}","b"]`, expect.stringContaining('"Active",2,')],
      [`["${CAMPAIGN}","c"]`, expect.stringContaining('"Active",3,')],
    ]);
  });

  it("refuses a document that is not the campaigns with their objectives", () => {
    const parse = (store: ChangeLog.ChangeLogStore, response: unknown) =>
      changeLog.parseChangeLogEntries(store, response);
    const { MILITARY_CAMPAIGN_STATES: campaigns } = job;
    const { MILITARY_CAMPAIGN_OBJECTIVE_STATES: objectives } = job;
    expect(parse(campaigns, { error: "Timeout" })).toBeNull();
    expect(parse(campaigns, [])).toBeNull();
    expect(parse(objectives, { error: "Timeout" })).toBeNull();
    // A campaign without its objectives would end every one of them.
    expect(parse(objectives, { [CAMPAIGN]: { id: CAMPAIGN } })).toBeNull();
    expect(parse(objectives, { [CAMPAIGN]: null })).toBeNull();
    expect(
      parse(objectives, { [CAMPAIGN]: { id: CAMPAIGN, objectives: { a: 1 } } }),
    ).toBeNull();
    expect(
      parse(objectives, {
        [CAMPAIGN]: {
          id: CAMPAIGN,
          objectives: { a: { id: "a", state: "Active" } },
        },
      }),
    ).toEqual(
      new Map([
        [
          `["${CAMPAIGN}","a"]`,
          '["Active",null,null,null,null,null,null,null]',
        ],
      ]),
    );
  });
});
