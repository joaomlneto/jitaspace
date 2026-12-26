/**
 * @jest-environment node
 */
import { beforeEach, describe, expect, it, jest } from "@jest/globals";

import type { PatchNotesRun } from "~/lib/patch-notes";

const mockRevalidateTag = jest.fn();
jest.mock("next/cache", () => ({
  revalidateTag: (...args: unknown[]) => mockRevalidateTag(...args),
  cacheTag: jest.fn(),
  cacheLife: jest.fn(),
}));

const mockEnv: { CRON_SECRET?: string; ANTHROPIC_API_KEY?: string } = {};
jest.mock("~/env", () => ({ env: mockEnv }));

jest.mock("~/lib/db", () => ({ prisma: { tag: "main-db" } }));

const mockGenerate = jest.fn<(args: unknown) => Promise<PatchNotesRun>>();
jest.mock("~/lib/patch-notes", () => ({
  PATCH_NOTES_CACHE_TAG: "patch-notes",
  generateMissingBuildSummaries: (args: unknown) => mockGenerate(args),
}));

const SECRET = "0123456789abcdef-test-secret";

// Loaded lazily, after the mocks above are registered: @swc/jest does not hoist
// jest.mock above a top-level import.
const post = (authorization?: string) =>
  (
    require("../app/api/patch-notes/generate/route") as {
      POST: (request: Request) => Promise<Response>;
    }
  ).POST(
    new Request("https://www.jita.space/api/patch-notes/generate", {
      method: "POST",
      headers: authorization ? { authorization } : {},
    }),
  );

const run = (overrides: Partial<PatchNotesRun> = {}): PatchNotesRun => ({
  generated: [],
  declined: [],
  failed: [],
  historyComplete: true,
  ...overrides,
});

beforeEach(() => {
  mockRevalidateTag.mockReset();
  mockGenerate.mockReset();
  mockGenerate.mockResolvedValue(run());
  mockEnv.CRON_SECRET = SECRET;
  mockEnv.ANTHROPIC_API_KEY = "sk-ant-test";
});

describe("POST /api/patch-notes/generate", () => {
  it("rejects a request without the secret, without generating", async () => {
    const res = await post("Bearer not-the-secret");

    expect(res.status).toBe(401);
    expect(mockGenerate).not.toHaveBeenCalled();
  });

  it("answers 503 when no Anthropic key is configured", async () => {
    delete mockEnv.ANTHROPIC_API_KEY;
    const res = await post(`Bearer ${SECRET}`);

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: "ANTHROPIC_API_KEY is not set",
    });
    expect(mockGenerate).not.toHaveBeenCalled();
  });

  it("summarizes the newest builds into the main database", async () => {
    await post(`Bearer ${SECRET}`);

    expect(mockGenerate).toHaveBeenCalledWith(
      expect.objectContaining({
        db: { tag: "main-db" },
        lookback: 10,
        limit: 5,
        backfillLimit: 2,
      }),
    );
  });

  it("marks the cached summaries stale once it has written one", async () => {
    const result = run({
      generated: [{ build: 3, summary: "New SKINs.", model: "m" }],
      failed: [{ build: 2, error: "boom" }],
      historyComplete: false,
    });
    mockGenerate.mockResolvedValue(result);

    const res = await post(`Bearer ${SECRET}`);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(result);
    expect(mockRevalidateTag).toHaveBeenCalledWith("patch-notes", "max");
  });

  it("revalidates nothing when there was nothing to do", async () => {
    const res = await post(`Bearer ${SECRET}`);

    expect(res.status).toBe(200);
    expect(mockRevalidateTag).not.toHaveBeenCalled();
  });

  it("answers 502 when every build it tried failed", async () => {
    mockGenerate.mockResolvedValue(
      run({ failed: [{ build: 3, error: "boom" }], historyComplete: false }),
    );

    const res = await post(`Bearer ${SECRET}`);

    expect(res.status).toBe(502);
    expect(mockRevalidateTag).not.toHaveBeenCalled();
  });

  it("answers 200 when the model declined a build and another failed", async () => {
    mockGenerate.mockResolvedValue(
      run({
        declined: [{ build: 4, category: "cyber" }],
        failed: [{ build: 3, error: "boom" }],
      }),
    );

    const res = await post(`Bearer ${SECRET}`);

    expect(res.status).toBe(200);
    // A declined build has no text to show, so nothing is stale.
    expect(mockRevalidateTag).not.toHaveBeenCalled();
  });
});
