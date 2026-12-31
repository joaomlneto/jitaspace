import {
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type { describeTypeLists as DescribeTypeLists } from "../jobs/scrape/sde/describeTypeLists";
import { NonRetriableError } from "../core";

// @swc/jest doesn't hoist jest.mock, so the mocks are declared first and the
// job is imported lazily.
interface Reply {
  stop_reason: string;
  content: { type: string; text: string }[];
}
const env: { ANTHROPIC_API_KEY?: string } = {};
const create = jest.fn<(params: Request) => Promise<Reply>>();
const executeRaw = jest.fn<(...args: unknown[]) => Promise<number>>();
const candidateIds = jest.fn<(all: boolean) => Promise<number[]>>();
const send = jest.fn<(jobId: string, payload: unknown) => Promise<void>>();
const warn = jest.fn();

interface Request {
  model: string;
  output_config: { effort: string };
  messages: { role: string; content: unknown }[];
}

jest.mock("../env", () => ({ env }));
jest.mock("../db", () => ({ prisma: { $executeRawUnsafe: executeRaw } }));
jest.mock("p-limit", () => ({
  __esModule: true,
  default: () => (fn: () => unknown) => fn(),
}));
jest.mock("@anthropic-ai/sdk", () => ({
  __esModule: true,
  default: class {
    beta = { messages: { create } };
  },
}));
jest.mock("../helpers/typeListDescriber", () => ({
  typeListDescriber: {
    noun: "type-list",
    table: "TypeList",
    idColumn: "typeListId",
    model: "test-model",
    effort: "high",
    systemPrompt: "Describe it.",
    idOf: (input: { id: number }) => input.id,
    userContent: (input: unknown) => input,
    check: (text: string) => (text.startsWith("bad") ? "a problem" : null),
    loadInputs: (ids: number[]) => Promise.resolve(ids.map((id) => ({ id }))),
    candidateIds,
  },
}));

let describeTypeLists: typeof DescribeTypeLists;
let MAX_LISTS_PER_RUN: number;
beforeAll(async () => {
  ({ describeTypeLists, MAX_LISTS_PER_RUN } =
    await import("../jobs/scrape/sde/describeTypeLists"));
});

const reply = (text: string): Reply => ({
  stop_reason: "end_turn",
  content: [{ type: "text", text }],
});
/** The id of the list a request is about. */
const listOf = (request: Request) =>
  (JSON.parse(request.messages[0]?.content as string) as { id: number }).id;

const run = () =>
  describeTypeLists.handler({
    logger: { warn },
    send,
  } as unknown as Parameters<typeof describeTypeLists.handler>[0]);

beforeEach(() => {
  env.ANTHROPIC_API_KEY = "test-key";
  candidateIds.mockResolvedValue([1, 2]);
  create.mockImplementation((request) =>
    Promise.resolve(reply(`Text ${listOf(request)}`)),
  );
  executeRaw.mockResolvedValue(1);
  send.mockResolvedValue(undefined);
});

describe("describe-type-lists", () => {
  it("does nothing, even without a key, when every list has a description", async () => {
    env.ANTHROPIC_API_KEY = undefined;
    candidateIds.mockResolvedValue([]);
    await expect(run()).resolves.toEqual({
      described: [],
      failed: [],
      left: 0,
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("fails for good, and says why, without a key", async () => {
    env.ANTHROPIC_API_KEY = undefined;
    await expect(run()).rejects.toThrow(NonRetriableError);
    expect(create).not.toHaveBeenCalled();
  });

  it("describes the lists without a description, then refreshes the pages", async () => {
    await expect(run()).resolves.toEqual({
      described: [1, 2],
      failed: [],
      left: 0,
    });
    // Not the lists that already have one.
    expect(candidateIds).toHaveBeenCalledWith(false);
    expect(create.mock.calls[0]?.[0]).toMatchObject({
      model: "test-model",
      output_config: { effort: "high" },
    });
    expect(executeRaw).toHaveBeenCalledWith(
      expect.stringContaining('t."customDescription" IS NULL'),
      1,
      "Text 1",
    );
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("revalidate-sde-cache", {});
  });

  it("asks once more after a bad answer, and stores nothing after a second", async () => {
    create.mockImplementation((request) =>
      Promise.resolve(
        reply(
          listOf(request) === 1 && request.messages.length > 1
            ? "Better"
            : "bad text",
        ),
      ),
    );
    await expect(run()).resolves.toEqual({
      described: [1],
      failed: [2],
      left: 0,
    });
    expect(executeRaw).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.any(String), { failed: [2] });
  });

  it("keeps what it wrote when one request fails, then fails so it is retried", async () => {
    create.mockImplementation((request) =>
      listOf(request) === 1
        ? Promise.reject(new Error("overloaded"))
        : Promise.resolve(reply("Text 2")),
    );
    await expect(run()).rejects.toThrow("overloaded");
    expect(executeRaw).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("revalidate-sde-cache", {});
  });

  it("stops at its limit, so an empty database does not run up a bill", async () => {
    candidateIds.mockResolvedValue(
      Array.from({ length: MAX_LISTS_PER_RUN + 3 }, (_, i) => i + 1),
    );
    await expect(run()).resolves.toMatchObject({ left: 3 });
    expect(create).toHaveBeenCalledTimes(MAX_LISTS_PER_RUN);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("3 more lists"));
  });
});
