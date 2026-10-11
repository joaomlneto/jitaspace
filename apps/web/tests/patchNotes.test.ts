/**
 * @jest-environment node
 */
import type Anthropic from "@anthropic-ai/sdk";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";

import type { Db } from "@jitaspace/db";

import type { BuildPage } from "~/lib/history";
import type * as PatchNotesModule from "~/lib/patch-notes";
import { PATCH_NOTES_PROMPT_VERSION } from "~/lib/patch-notes-prompt";

interface BuildRow {
  buildNumber: number;
  releasedAt: Date | null;
  server: "tranquility" | "singularity" | null;
}

// The history database: builds, the diff into each, and how many decoded-SDE
// changes each diff carries.
let mockBuilds: BuildRow[] = [];
let mockDiffs: { id: number; toBuild: number }[] = [];
let mockChangeCounts: Record<number, number> = {};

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
            .slice(0, take),
        ),
    },
    buildDiff: {
      findMany: ({ where }: { where: { toBuild: { in: number[] } } }) =>
        Promise.resolve(
          mockDiffs.filter((d) => where.toBuild.in.includes(d.toBuild)),
        ),
    },
    change: {
      groupBy: ({ where }: { where: { diffId: { in: number[] } } }) =>
        Promise.resolve(
          where.diffId.in
            .filter((id) => (mockChangeCounts[id] ?? 0) > 0)
            .map((diffId) => ({ diffId, _count: mockChangeCounts[diffId] })),
        ),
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
  writeBuildSummary: (client: unknown, input: string) =>
    mockWriteBuildSummary(client, input),
}));

// Lazy-require after jest.mock: next/jest (SWC) does not hoist jest.mock.
const {
  generateMissingBuildSummaries,
  getCachedBuildSummary,
  recentChangedBuilds,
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
      findMany: ({
        where,
      }: {
        where: {
          buildNumber: { in: number[] };
          promptVersion: { gte: number };
        };
      }) =>
        Promise.resolve(
          where.buildNumber.in
            .filter(
              (b) =>
                ((rows.get(b)?.promptVersion as number | undefined) ?? -1) >=
                where.promptVersion.gte,
            )
            .map((buildNumber) => ({ buildNumber })),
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

describe("recentChangedBuilds", () => {
  it("returns the newest builds with decoded-SDE changes, newest first", async () => {
    seedBuilds(1, 6);
    mockChangeCounts[5] = 0; // only localization strings changed
    delete mockChangeCounts[3];

    await expect(recentChangedBuilds(3)).resolves.toEqual([6, 4, 2]);
  });

  it("leaves out Singularity and pre-2012 builds", async () => {
    seedBuilds(1, 3);
    mockBuilds[2] = { ...mockBuilds[2]!, server: "singularity" };
    mockBuilds[1] = { ...mockBuilds[1]!, releasedAt: new Date("2011-05-06") };

    await expect(recentChangedBuilds(5)).resolves.toEqual([1]);
  });

  it("pages back through the history until it has enough", async () => {
    seedBuilds(1, 450);
    for (let b = 200; b <= 450; b++) delete mockChangeCounts[b];

    const builds = await recentChangedBuilds(10);
    expect(builds).toEqual([199, 198, 197, 196, 195, 194, 193, 192, 191, 190]);
  });

  it("returns what there is when the history runs out", async () => {
    seedBuilds(1, 2);
    await expect(recentChangedBuilds(100)).resolves.toEqual([2, 1]);
  });
});

describe("generateMissingBuildSummaries", () => {
  it("summarizes the newest builds without a summary, up to the limit", async () => {
    seedBuilds(1, 6);
    const { db, rows } = fakeDb([6, 4]);

    const run = await generateMissingBuildSummaries({
      db,
      anthropic,
      lookback: 5,
      limit: 2,
    });

    expect(run.generated.map((g) => g.build)).toEqual([5, 3]);
    expect(run.failed).toEqual([]);
    expect(run.remaining).toBe(1); // build 2; build 1 is past the lookback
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

  it("rewrites a summary an older prompt wrote", async () => {
    seedBuilds(1, 3);
    const { db, rows } = fakeDb([3, 1], [2]);

    const run = await generateMissingBuildSummaries({
      db,
      anthropic,
      lookback: 3,
      limit: 5,
    });

    expect(run.generated.map((g) => g.build)).toEqual([2]);
    expect(rows.get(2)).toMatchObject({
      promptVersion: PATCH_NOTES_PROMPT_VERSION,
    });
  });

  it("does nothing when every recent build has a summary", async () => {
    seedBuilds(1, 3);
    const { db, upsert } = fakeDb([1, 2, 3]);

    await expect(
      generateMissingBuildSummaries({ db, anthropic, lookback: 3, limit: 5 }),
    ).resolves.toEqual({ generated: [], failed: [], remaining: 0 });
    expect(mockReadBuildPage).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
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

    const run = await generateMissingBuildSummaries({
      db,
      anthropic,
      lookback: 3,
      limit: 3,
      concurrency: 1,
    });

    expect(run.generated.map((g) => g.build)).toEqual([2, 1]);
    expect(run.failed).toEqual([{ build: 3, error: "model unavailable" }]);
    expect(run.remaining).toBe(1);
    expect([...rows.keys()].sort()).toEqual([1, 2]);
  });

  it("does not ask the model about a build with nothing to show", async () => {
    seedBuilds(1, 1);
    const { db } = fakeDb();
    mockReadBuildPage.mockResolvedValue(null);

    const run = await generateMissingBuildSummaries({
      db,
      anthropic,
      lookback: 1,
      limit: 1,
    });

    expect(run.failed).toEqual([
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
