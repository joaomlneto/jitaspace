import { describe, expect, it, jest } from "@jest/globals";

import type { DiscordMessage, NotifyResult } from "@jitaspace/discord";

import type {
  AnnouncementState,
  HistoryApiBuildIndex,
  HistoryApiMeta,
} from "../jobs/history/announceNewBuilds";
import { NonRetriableError } from "../core";
import {
  announceNewBuildsOnce,
  collectNewBuilds,
  MAX_BUILDS_PER_ANNOUNCEMENT,
  planBuildAnnouncement,
  resolveWebAppOrigin,
  shouldWaitForSummary,
  SUMMARY_WAIT_MS,
} from "../jobs/history/announceNewBuilds";

const SITE = "https://www.jita.space";

describe("planBuildAnnouncement", () => {
  it("records the newest build without posting on the first run", () => {
    expect(planBuildAnnouncement(10, null)).toEqual({
      action: "seed",
      build: 10,
    });
  });

  it("announces a build newer than the last one announced", () => {
    expect(planBuildAnnouncement(11, 10)).toEqual({
      action: "announce",
      build: 11,
    });
  });

  it("does nothing when nothing is newer", () => {
    expect(planBuildAnnouncement(10, 10)).toEqual({
      action: "none",
      reason: "up-to-date",
    });
    expect(planBuildAnnouncement(9, 10)).toEqual({
      action: "none",
      reason: "up-to-date",
    });
  });

  it("does nothing when the history holds no build", () => {
    expect(planBuildAnnouncement(null, null)).toEqual({
      action: "none",
      reason: "no-build",
    });
  });
});

describe("shouldWaitForSummary", () => {
  it("does not wait when nothing says how old the build is", () => {
    expect(shouldWaitForSummary(null, null, RECORDED_AT)).toBe(false);
    expect(shouldWaitForSummary(null, "not a date", RECORDED_AT)).toBe(false);
  });
});

const summary = (added: number) => ({ added, modified: 0, removed: 0 });

/** A chain of builds, each with one diff from the one before it. */
const indexes: Record<number, HistoryApiBuildIndex> = {
  100: {
    build: 100,
    date: "2026-12-01",
    server: "tranquility",
    summaryText: null,
    from: [],
  },
  101: {
    build: 101,
    date: "2026-12-02",
    server: "tranquility",
    summaryText: null,
    from: [{ build: 100, server: "tranquility", summary: summary(1) }],
  },
  // A Singularity build Tranquility never ran.
  102: {
    build: 102,
    date: "2026-12-03",
    server: "singularity",
    summaryText: null,
    from: [{ build: 101, server: "tranquility", summary: summary(2) }],
  },
  103: {
    build: 103,
    date: "2026-12-04",
    server: "tranquility",
    summaryText: 'New <a href="/type/587">Rifter</a> SKINs.',
    from: [
      // An older backfill diff: the newest predecessor wins.
      { build: 100, server: "tranquility", summary: summary(99) },
      { build: 102, server: "singularity", summary: summary(3) },
    ],
  },
};

const readIndex = jest.fn((build: number) => {
  const index = indexes[build];
  return index
    ? Promise.resolve(index)
    : Promise.reject(new Error(`no build ${build}`));
});

describe("collectNewBuilds", () => {
  it("reads only the newest build when it follows the last announced", async () => {
    readIndex.mockClear();
    expect(await collectNewBuilds(101, 100, readIndex)).toEqual([
      {
        build: 101,
        date: "2026-12-02",
        summary: summary(1),
        summaryText: null,
      },
    ]);
    expect(readIndex).toHaveBeenCalledTimes(1);
  });

  it("walks back to the last announced build, skipping test-server builds", async () => {
    expect(await collectNewBuilds(103, 100, readIndex)).toEqual([
      {
        build: 103,
        date: "2026-12-04",
        summary: summary(3),
        summaryText: 'New <a href="/type/587">Rifter</a> SKINs.',
      },
      {
        build: 101,
        date: "2026-12-02",
        summary: summary(1),
        summaryText: null,
      },
    ]);
  });

  it("stops at a build with no diff into it", async () => {
    expect(await collectNewBuilds(100, 50, readIndex)).toEqual([
      { build: 100, date: "2026-12-01", summary: null, summaryText: null },
    ]);
  });

  it("walks back at most MAX_BUILDS_PER_ANNOUNCEMENT builds", async () => {
    const endless = jest.fn((build: number) =>
      Promise.resolve<HistoryApiBuildIndex>({
        build,
        date: null,
        server: "tranquility",
        summaryText: null,
        from: [
          { build: build - 1, server: "tranquility", summary: summary(1) },
        ],
      }),
    );
    const builds = await collectNewBuilds(1000, 1, endless);
    expect(builds).toHaveLength(MAX_BUILDS_PER_ANNOUNCEMENT);
    expect(endless).toHaveBeenCalledTimes(MAX_BUILDS_PER_ANNOUNCEMENT);
  });
});

/** In-memory {@link AnnouncementState} with Redis's NX semantics. */
const memoryState = (lastAnnounced: number | null) => {
  const data = {
    last: lastAnnounced,
    claims: new Set<number>(),
  };
  const state: AnnouncementState = {
    lastAnnounced: () => Promise.resolve(data.last),
    seed: (build) => {
      data.last ??= build;
      return Promise.resolve();
    },
    claim: (build) => {
      if (data.claims.has(build)) return Promise.resolve(false);
      data.claims.add(build);
      return Promise.resolve(true);
    },
    release: (build) => {
      data.claims.delete(build);
      return Promise.resolve();
    },
    recordAnnounced: (build) => {
      data.last = build;
      return Promise.resolve();
    },
  };
  return { data, state };
};

const meta = (build: number | null): HistoryApiMeta => ({
  servers: [
    {
      server: "tranquility",
      latest:
        build === null
          ? null
          : { build, date: "2026-12-04", recordedAt: "2026-12-04T11:00:00Z" },
    },
    // Singularity's newer build is never announced.
    {
      server: "singularity",
      latest: { build: 999, date: null, recordedAt: null },
    },
  ],
});

const RECORDED_AT = Date.parse("2026-12-04T11:00:00Z");

const delivered: NotifyResult = {
  sent: 1,
  failed: 0,
  removed: 0,
  lookupFailed: false,
};

const run = ({
  latest,
  lastAnnounced,
  notifyResult = delivered,
  now = RECORDED_AT + SUMMARY_WAIT_MS,
}: {
  latest: number | null;
  lastAnnounced: number | null;
  notifyResult?: NotifyResult | null | Error;
  now?: number;
}) => {
  const { data, state } = memoryState(lastAnnounced);
  const notify = jest.fn((_message: DiscordMessage) =>
    notifyResult instanceof Error
      ? Promise.reject(notifyResult)
      : Promise.resolve(notifyResult),
  );
  const getJson = jest.fn((path: string) => {
    if (path === "/api/history") return Promise.resolve(meta(latest));
    const build = Number(/^\/api\/history\/diff\/(\d+)$/.exec(path)?.[1]);
    return readIndex(build);
  });
  return {
    data,
    state,
    notify,
    getJson,
    go: (at = now) =>
      announceNewBuildsOnce({
        siteUrl: SITE,
        getJson,
        state,
        notify,
        now: () => at,
      }),
  };
};

describe("announceNewBuildsOnce", () => {
  it("only records the newest build on the first run", async () => {
    const r = run({ latest: 103, lastAnnounced: null });
    expect(await r.go()).toEqual({ action: "seed", build: 103 });
    expect(r.data.last).toBe(103);
    expect(r.notify).not.toHaveBeenCalled();
  });

  it("posts one message for every build since the last announced", async () => {
    const r = run({ latest: 103, lastAnnounced: 100 });
    expect(await r.go()).toEqual({
      action: "announced",
      build: 103,
      builds: [103, 101],
    });
    expect(r.data.last).toBe(103);
    expect(r.notify).toHaveBeenCalledTimes(1);
    const embed = r.notify.mock.calls[0]?.[0].embeds?.[0];
    expect(embed?.url).toBe(`${SITE}/history/build/103`);
    expect(embed?.description).toContain(
      `New [Rifter](${SITE}/type/587) SKINs.\n\n3 changes`,
    );
    expect(embed?.description).toContain(`[101](${SITE}/history/build/101)`);
    expect(embed?.timestamp).toBe("2026-12-04T11:00:00Z");
  });

  it("does nothing when the newest build was already announced", async () => {
    const r = run({ latest: 103, lastAnnounced: 103 });
    expect(await r.go()).toEqual({ action: "none", reason: "up-to-date" });
    expect(r.getJson).toHaveBeenCalledTimes(1);
    expect(r.notify).not.toHaveBeenCalled();
  });

  it("skips a build another run is already posting", async () => {
    const r = run({ latest: 101, lastAnnounced: 100 });
    await r.state.claim(101);
    expect(await r.go()).toEqual({ action: "claimed-elsewhere", build: 101 });
    expect(r.notify).not.toHaveBeenCalled();
    expect(r.data.last).toBe(100);
  });

  it("does not post twice when run twice", async () => {
    const r = run({ latest: 101, lastAnnounced: 100 });
    await r.go();
    expect(await r.go()).toEqual({ action: "none", reason: "up-to-date" });
    expect(r.notify).toHaveBeenCalledTimes(1);
  });

  it("releases the claim and keeps the marker when the post reached nobody", async () => {
    const r = run({
      latest: 101,
      lastAnnounced: 100,
      notifyResult: { sent: 0, failed: 2, removed: 0, lookupFailed: false },
    });
    expect(await r.go()).toEqual({ action: "not-delivered", build: 101 });
    expect(r.data.last).toBe(100);
    expect(r.data.claims.has(101)).toBe(false);
  });

  it("retries later when no bot token is set", async () => {
    const r = run({ latest: 101, lastAnnounced: 100, notifyResult: null });
    expect(await r.go()).toEqual({ action: "not-delivered", build: 101 });
    expect(r.data.last).toBe(100);
    expect(r.data.claims.has(101)).toBe(false);
  });

  it("advances when no channel is subscribed", async () => {
    const r = run({
      latest: 101,
      lastAnnounced: 100,
      notifyResult: { sent: 0, failed: 0, removed: 0, lookupFailed: false },
    });
    expect(await r.go()).toMatchObject({ action: "announced", build: 101 });
    expect(r.data.last).toBe(101);
  });

  it("claims nothing when the newest build cannot be read", async () => {
    const r = run({ latest: 104, lastAnnounced: 100 });
    await expect(r.go()).rejects.toThrow("no build 104");
    expect(r.data.claims.has(104)).toBe(false);
    expect(r.data.last).toBe(100);
  });

  it("releases the claim when reading an earlier build fails", async () => {
    const r = run({ latest: 103, lastAnnounced: 100 });
    // The newest build is read first, then the one before it.
    readIndex
      .mockImplementationOnce((b) => Promise.resolve(indexes[b]!))
      .mockRejectedValueOnce(new Error("boom"));
    await expect(r.go()).rejects.toThrow("boom");
    expect(r.data.claims.has(103)).toBe(false);
    expect(r.data.last).toBe(100);
  });

  it("holds a fresh build with no summary, then posts its counts alone", async () => {
    const r = run({ latest: 101, lastAnnounced: 100 });
    expect(await r.go(RECORDED_AT + SUMMARY_WAIT_MS - 1)).toEqual({
      action: "waiting-for-summary",
      build: 101,
    });
    expect(r.notify).not.toHaveBeenCalled();
    expect(r.data.claims.has(101)).toBe(false);
    expect(r.data.last).toBe(100);

    expect(await r.go(RECORDED_AT + SUMMARY_WAIT_MS)).toMatchObject({
      action: "announced",
      build: 101,
    });
    expect(r.notify.mock.calls[0]?.[0].embeds?.[0]?.description).toBe(
      "1 change to the static data: 1 added.",
    );
  });

  it("posts a fresh build at once when its summary is written", async () => {
    const r = run({ latest: 103, lastAnnounced: 102, now: RECORDED_AT });
    expect(await r.go()).toMatchObject({ action: "announced", build: 103 });
  });

  it("releases the claim when posting throws", async () => {
    const r = run({
      latest: 101,
      lastAnnounced: 100,
      notifyResult: new Error("boom"),
    });
    await expect(r.go()).rejects.toThrow("boom");
    expect(r.data.claims.has(101)).toBe(false);
  });
});

describe("resolveWebAppOrigin", () => {
  it("defaults to production", () => {
    expect(resolveWebAppOrigin(undefined)).toBe(SITE);
    expect(resolveWebAppOrigin("  ")).toBe(SITE);
  });

  it("drops a path or trailing slash", () => {
    expect(resolveWebAppOrigin("http://localhost:3000/")).toBe(
      "http://localhost:3000",
    );
  });

  it("rejects a relative URL without retrying", () => {
    expect(() => resolveWebAppOrigin("jita.space")).toThrow(NonRetriableError);
  });
});
