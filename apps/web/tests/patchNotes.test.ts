/**
 * @jest-environment node
 */
import type Anthropic from "@anthropic-ai/sdk";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";

import type { Db } from "@jitaspace/db";

import type { BuildPage } from "~/lib/history";
import type * as PatchNotesModule from "~/lib/patch-notes";
import { BuildSummaryDeclinedError } from "~/lib/patch-notes-generate";
import { PATCH_NOTES_PROMPT_VERSION } from "~/lib/patch-notes-prompt";

interface BuildRow {
  buildNumber: number;
  releasedAt: Date | null;
  server: "tranquility" | "singularity";
}

// The history database: builds, the diff into each, and how many decoded-SDE
// changes each diff carries.
let mockBuilds: BuildRow[] = [];
let mockDiffs: { id: number; toBuild: number }[] = [];
let mockChangeCounts: Record<number, number> = {};
// The diffs whose changes were counted, to check what the walk skips.
let mockCountedDiffs: number[] = [];

jest.mock("@jitaspace/db-builds", () => ({
  buildsDb: {
    build: {
      findMany: ({
        where,
        take,
      }: {
        where?: { buildNumber: { lt: number } };
        take: number;
      }) =>
        Promise.resolve(
          [...mockBuilds]
            .sort((a, b) => b.buildNumber - a.buildNumber)
            .filter((b) => !where || b.buildNumber < where.buildNumber.lt)
            .slice(0, take)
            .map((b) => ({
              buildNumber: b.buildNumber,
              deployments: [{ server: b.server, firstSeenAt: b.releasedAt }],
            })),
        ),
    },
    buildDiff: {
      findMany: ({ where }: { where: { toBuild: { in: number[] } } }) =>
        Promise.resolve(
          mockDiffs.filter((d) => where.toBuild.in.includes(d.toBuild)),
        ),
    },
    change: {
      groupBy: ({ where }: { where: { diffId: { in: number[] } } }) => {
        mockCountedDiffs.push(...where.diffId.in);
        return Promise.resolve(
          where.diffId.in
            .filter((id) => (mockChangeCounts[id] ?? 0) > 0)
            .map((diffId) => ({ diffId, _count: mockChangeCounts[diffId] })),
        );
      },
    },
  },
}));

const mockSummaryFindUnique = jest.fn<(args: unknown) => Promise<unknown>>();
jest.mock("~/lib/db", () => ({
  prisma: {
    buildSummary: {
      findUnique: (args: unknown) => mockSummaryFindUnique(args),
    },
  },
}));

const mockReadBuildPage =
  jest.fn<(build: number) => Promise<BuildPage | null>>();
jest.mock("~/app/history/build/[build]/data", () => ({
  readBuildPage: (build: number) => mockReadBuildPage(build),
}));

const mockWriteBuildSummary =
  jest.fn<(client: unknown, input: string) => Promise<unknown>>();
jest.mock("~/lib/patch-notes-generate", () => ({
  // The real class (imported above), so the generator's instanceof matches.
  BuildSummaryDeclinedError,
  writeBuildSummary: (client: unknown, input: string) =>
    mockWriteBuildSummary(client, input),
}));

// Lazy-require after jest.mock: next/jest (SWC) does not hoist jest.mock.
const {
  generateMissingBuildSummaries,
  findBuildsToSummarize,
  getCachedBuildSummary,
} = require("~/lib/patch-notes") as typeof PatchNotesModule;

const anthropic = {} as Anthropic;

/**
 * A stand-in for the database summaries are kept in, holding a current-prompt
 * summary for each of `existing`, and an older-prompt one for each of `stale`.
 */
function fakeDb(existing: number[] = [], stale: number[] = []) {
  const rows = new Map<number, Record<string, unknown>>([
    ...existing.map(
      (b) =>
        [
          b,
          { buildNumber: b, promptVersion: PATCH_NOTES_PROMPT_VERSION },
        ] as const,
    ),
    ...stale.map(
      (b) =>
        [
          b,
          { buildNumber: b, promptVersion: PATCH_NOTES_PROMPT_VERSION - 1 },
        ] as const,
    ),
  ]);
  const upsert = jest.fn(
    ({
      where,
      create,
    }: {
      where: { buildNumber: number };
      create: Record<string, unknown>;
    }) => {
      rows.set(where.buildNumber, create);
      return Promise.resolve(create);
    },
  );
  const db = {
    buildSummary: {
      findMany: ({ where }: { where: { buildNumber: { in: number[] } } }) =>
        Promise.resolve(
          where.buildNumber.in.flatMap((b) => {
            const row = rows.get(b);
            return row
              ? [{ buildNumber: b, promptVersion: row.promptVersion as number }]
              : [];
          }),
        ),
      upsert,
    },
  } as unknown as Db;
  return { db, rows, upsert };
}

const page = (build: number, changes = 1): BuildPage => ({
  build,
  date: "2026-10-06",
  changes: Array.from({ length: changes }, (_, i) => ({
    entityId: i + 1,
    kind: "added" as const,
  })),
  names: {},
  files: { added: [], changed: [], removed: [] },
  strings: {},
});

/** Builds `from`…`to`, one diff each (id = build), all with changes. */
function seedBuilds(from: number, to: number) {
  for (let b = from; b <= to; b++) {
    mockBuilds.push({
      buildNumber: b,
      releasedAt: new Date("2026-10-01"),
      server: "tranquility",
    });
    mockDiffs.push({ id: b, toBuild: b });
    mockChangeCounts[b] = 3;
  }
}

beforeEach(() => {
  mockBuilds = [];
  mockDiffs = [];
  mockChangeCounts = {};
  mockCountedDiffs = [];
  mockSummaryFindUnique.mockReset();
  mockReadBuildPage.mockReset();
  mockReadBuildPage.mockImplementation((build) => Promise.resolve(page(build)));
  mockWriteBuildSummary.mockReset();
  mockWriteBuildSummary.mockImplementation((_client, input) =>
    Promise.resolve({
      summary: `Summary of: ${input.split("\n")[0]}`,
      model: "claude-opus-5-5",
      inputTokens: 900,
      outputTokens: 120,
    }),
  );
});

describe("findBuildsToSummarize", () => {
  const find = (
    db: Db,
    opts: { lookback?: number; limit?: number; backfillLimit?: number } = {},
  ) =>
    findBuildsToSummarize({
      db,
      lookback: opts.lookback ?? 3,
      limit: opts.limit ?? 5,
      backfillLimit: opts.backfillLimit ?? 2,
    });

  it("queues changed builds without a summary, newest first", async () => {
    seedBuilds(1, 6);
    mockChangeCounts[5] = 0; // only localization strings changed
    delete mockChangeCounts[3];
    const { db } = fakeDb();

    await expect(
      find(db, { lookback: 3, limit: 3, backfillLimit: 0 }),
    ).resolves.toEqual({ queue: [6, 4, 2], historyComplete: false });
  });

  it("leaves out Singularity and pre-2012 builds", async () => {
    seedBuilds(1, 3);
    mockBuilds[2] = { ...mockBuilds[2]!, server: "singularity" };
    mockBuilds[1] = { ...mockBuilds[1]!, releasedAt: new Date("2011-05-06") };
    const { db } = fakeDb();

    await expect(find(db)).resolves.toEqual({
      queue: [1],
      historyComplete: true,
    });
  });

  it("backfills older builds after the fresh ones, up to the backfill limit", async () => {
    seedBuilds(1, 10);
    const { db } = fakeDb([10, 8]);

    // Fresh: 10, 9, 8 (the newest three changed builds); 9 is missing.
    // Backfill: 7 and 6, then the backfill limit stops the walk.
    await expect(
      find(db, { lookback: 3, limit: 5, backfillLimit: 2 }),
    ).resolves.toEqual({ queue: [9, 7, 6], historyComplete: false });
  });

  it("gives fresh builds the whole limit before any backfill", async () => {
    seedBuilds(1, 10);
    const { db } = fakeDb();

    await expect(
      find(db, { lookback: 4, limit: 3, backfillLimit: 2 }),
    ).resolves.toEqual({ queue: [10, 9, 8], historyComplete: false });
    await expect(
      find(db, { lookback: 4, limit: 5, backfillLimit: 2 }),
    ).resolves.toEqual({ queue: [10, 9, 8, 7, 6], historyComplete: false });
  });

  it("backfills only what the fresh builds leave of the limit", async () => {
    seedBuilds(1, 10);
    const { db } = fakeDb([10]);

    // Fresh 9 and 8 take two of the three; one is left for the backfill.
    await expect(
      find(db, { lookback: 3, limit: 3, backfillLimit: 2 }),
    ).resolves.toEqual({ queue: [9, 8, 7], historyComplete: false });
  });

  it("counts a build with a summary row as changed without counting its changes", async () => {
    seedBuilds(1, 6);
    // Builds 6…4 are summarized; 2 is declined (no text, current prompt).
    const { db, rows } = fakeDb([6, 5, 4]);
    rows.set(2, { promptVersion: PATCH_NOTES_PROMPT_VERSION, summary: null });

    await expect(
      find(db, { lookback: 3, limit: 5, backfillLimit: 5 }),
    ).resolves.toEqual({ queue: [3, 1], historyComplete: true });
    expect(mockCountedDiffs.sort()).toEqual([1, 3]);
  });

  it("rewrites a summary an older prompt wrote, in the backfill too", async () => {
    seedBuilds(1, 5);
    const { db } = fakeDb([5, 4, 2], [3, 1]);

    await expect(
      find(db, { lookback: 2, limit: 5, backfillLimit: 5 }),
    ).resolves.toEqual({ queue: [3, 1], historyComplete: true });
  });

  it("pages back through the history", async () => {
    seedBuilds(1, 450);
    for (let b = 200; b <= 450; b++) delete mockChangeCounts[b];
    const { db } = fakeDb();

    const { queue } = await find(db, {
      lookback: 10,
      limit: 10,
      backfillLimit: 0,
    });
    expect(queue).toEqual([199, 198, 197, 196, 195, 194, 193, 192, 191, 190]);
  });

  it("walks the whole history when every build is described", async () => {
    seedBuilds(1, 450);
    const { db } = fakeDb(Array.from({ length: 450 }, (_, i) => i + 1));

    await expect(find(db)).resolves.toEqual({
      queue: [],
      historyComplete: true,
    });
    expect(mockCountedDiffs).toEqual([]);
  });

  it("is not complete when the queue fills on the last page", async () => {
    seedBuilds(1, 5);
    const { db } = fakeDb();

    await expect(
      find(db, { lookback: 1, limit: 5, backfillLimit: 2 }),
    ).resolves.toEqual({ queue: [5, 4, 3], historyComplete: false });
  });
});

describe("generateMissingBuildSummaries", () => {
  const run = (
    db: Db,
    opts: {
      lookback?: number;
      limit?: number;
      backfillLimit?: number;
      concurrency?: number;
    } = {},
  ) =>
    generateMissingBuildSummaries({
      db,
      anthropic,
      lookback: opts.lookback ?? 5,
      limit: opts.limit ?? 5,
      backfillLimit: opts.backfillLimit ?? 0,
      ...(opts.concurrency ? { concurrency: opts.concurrency } : {}),
    });

  it("summarizes and stores the builds it picks, newest first", async () => {
    seedBuilds(1, 6);
    const { db, rows } = fakeDb([6, 4]);

    const result = await run(db, { lookback: 5, limit: 2 });

    expect(result.generated.map((g) => g.build)).toEqual([5, 3]);
    expect(result.failed).toEqual([]);
    expect(result.declined).toEqual([]);
    expect(result.historyComplete).toBe(false);
    expect(rows.get(5)).toEqual({
      buildNumber: 5,
      summary: "Summary of: 2026-10-06 · 1 changes",
      model: "claude-opus-5-5",
      promptVersion: PATCH_NOTES_PROMPT_VERSION,
      inputTokens: 900,
      outputTokens: 120,
    });
    expect(mockWriteBuildSummary).toHaveBeenCalledWith(
      anthropic,
      expect.stringContaining("## New types (1)"),
    );
  });

  it("works back through older builds with the backfill limit", async () => {
    seedBuilds(1, 6);
    const { db } = fakeDb([6, 5]);

    const result = await run(db, { lookback: 2, limit: 5, backfillLimit: 2 });

    expect(result.generated.map((g) => g.build)).toEqual([4, 3]);
    expect(mockWriteBuildSummary).toHaveBeenCalledTimes(2);
  });

  it("does nothing when every build has a summary", async () => {
    seedBuilds(1, 3);
    const { db, upsert } = fakeDb([1, 2, 3]);

    await expect(run(db, { backfillLimit: 2 })).resolves.toEqual({
      generated: [],
      declined: [],
      failed: [],
      historyComplete: true,
    });
    expect(mockReadBuildPage).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });

  it("stores a refusal without a summary, so it is not asked again", async () => {
    seedBuilds(1, 2);
    const { db, rows } = fakeDb();
    mockWriteBuildSummary.mockImplementation((_client, input) =>
      input.includes("2026-10-06") && rows.size === 0
        ? Promise.reject(
            new BuildSummaryDeclinedError("cyber", {
              model: "claude-opus-5-5",
              inputTokens: 800,
              outputTokens: 0,
            }),
          )
        : Promise.resolve({
            summary: "ok",
            model: "claude-opus-5-5",
            inputTokens: 1,
            outputTokens: 1,
          }),
    );

    const result = await run(db, { concurrency: 1 });

    expect(result.declined).toEqual([{ build: 2, category: "cyber" }]);
    expect(result.generated.map((g) => g.build)).toEqual([1]);
    expect(result.failed).toEqual([]);
    expect(rows.get(2)).toEqual({
      buildNumber: 2,
      summary: null,
      model: "claude-opus-5-5",
      promptVersion: PATCH_NOTES_PROMPT_VERSION,
      inputTokens: 800,
      outputTokens: 0,
    });

    mockWriteBuildSummary.mockClear();
    await expect(run(db)).resolves.toMatchObject({ generated: [] });
    expect(mockWriteBuildSummary).not.toHaveBeenCalled();
  });

  it("reports a failed build and carries on with the rest", async () => {
    seedBuilds(1, 3);
    const { db, rows } = fakeDb();
    mockWriteBuildSummary.mockImplementation((_client, input) =>
      input.includes("3 changes")
        ? Promise.reject(new Error("model unavailable"))
        : Promise.resolve({
            summary: "ok",
            model: "claude-opus-5-5",
            inputTokens: 1,
            outputTokens: 1,
          }),
    );
    mockReadBuildPage.mockImplementation((build) =>
      Promise.resolve(page(build, build)),
    );

    const result = await run(db, { lookback: 3, limit: 3, concurrency: 1 });

    expect(result.generated.map((g) => g.build)).toEqual([2, 1]);
    expect(result.failed).toEqual([{ build: 3, error: "model unavailable" }]);
    expect([...rows.keys()].sort()).toEqual([1, 2]);
  });

  it("does not ask the model about a build with nothing to show", async () => {
    seedBuilds(1, 1);
    const { db } = fakeDb();
    mockReadBuildPage.mockResolvedValue(null);

    const result = await run(db, { lookback: 1, limit: 1 });

    expect(result.failed).toEqual([
      { build: 1, error: "The build has no recorded changes to summarize." },
    ]);
    expect(mockWriteBuildSummary).not.toHaveBeenCalled();
  });
});

describe("getCachedBuildSummary", () => {
  it("returns the stored text, or null when there is none", async () => {
    mockSummaryFindUnique.mockResolvedValueOnce({ summary: "New SKINs." });
    await expect(getCachedBuildSummary(3579973)).resolves.toBe("New SKINs.");
    expect(mockSummaryFindUnique).toHaveBeenCalledWith({
      where: { buildNumber: 3579973 },
      select: { summary: true },
    });

    mockSummaryFindUnique.mockResolvedValueOnce(null);
    await expect(getCachedBuildSummary(3586130)).resolves.toBeNull();
  });

  it("lets a database failure through for the caller to handle", async () => {
    mockSummaryFindUnique.mockRejectedValueOnce(new Error("db down"));
    await expect(getCachedBuildSummary(1)).rejects.toThrow("db down");
  });
});
