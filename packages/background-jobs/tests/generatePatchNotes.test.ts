import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type { JobContext } from "../core";
import type { generatePatchNotes as GeneratePatchNotes } from "../jobs/scrape/history/generatePatchNotes";
import { NonRetriableError } from "../core";

const SECRET = "0123456789abcdef-test-secret";

// The job reads its config through `env`; a mutable stand-in lets each test
// choose it. @swc/jest does not hoist jest.mock, so the module under test is
// imported lazily, after this is registered.
const mockEnv: { CRON_SECRET?: string; NEXT_PUBLIC_SITE_URL?: string } = {};
jest.mock("../env", () => ({ env: mockEnv }));

let generatePatchNotes: typeof GeneratePatchNotes;

beforeAll(async () => {
  ({ generatePatchNotes } =
    await import("../jobs/scrape/history/generatePatchNotes"));
});

const fetchMock = jest.fn<typeof fetch>();
const realFetch = globalThis.fetch;

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
  globalThis.fetch = fetchMock;
  mockEnv.CRON_SECRET = SECRET;
  mockEnv.NEXT_PUBLIC_SITE_URL = "https://preview.jita.space";
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

const run = () =>
  generatePatchNotes.handler({
    payload: {},
    attempt: 1,
    logger: {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    },
  } as unknown as JobContext<Record<string, never>>);

describe("generate-patch-notes", () => {
  it("runs hourly", () => {
    expect(generatePatchNotes.trigger).toEqual({
      type: "cron",
      cron: "TZ=UTC 50 * * * *",
    });
  });

  it("POSTs the secret to the web app's generate route", async () => {
    await expect(run()).resolves.toEqual({
      url: "https://preview.jita.space/api/patch-notes/generate",
    });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("https://preview.jita.space/api/patch-notes/generate");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toMatchObject({ authorization: `Bearer ${SECRET}` });
  });

  it("waits longer than the route may run", async () => {
    const timeout = jest.spyOn(AbortSignal, "timeout");
    await run();
    expect(timeout).toHaveBeenCalledWith(310_000);
    timeout.mockRestore();
  });

  it("fails without retrying when CRON_SECRET is unset", async () => {
    delete mockEnv.CRON_SECRET;
    await expect(run()).rejects.toBeInstanceOf(NonRetriableError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fails the run when the web app reports an error", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 502 }));
    await expect(run()).rejects.toThrow("answered 502");
  });
});
