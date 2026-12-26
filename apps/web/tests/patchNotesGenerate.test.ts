/**
 * @jest-environment node
 */
import type Anthropic from "@anthropic-ai/sdk";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";

import {
  BuildSummaryDeclinedError,
  writeBuildSummary,
} from "~/lib/patch-notes-generate";
import {
  PATCH_NOTES_MAX_LENGTH,
  PATCH_NOTES_MODEL,
  PATCH_NOTES_SYSTEM_PROMPT,
} from "~/lib/patch-notes-prompt";

interface FakeResponse {
  text?: string;
  stop_reason?: string;
  model?: string;
}

const mockCreate = jest.fn<(params: unknown) => Promise<unknown>>();
const client = {
  beta: { messages: { create: mockCreate } },
} as unknown as Anthropic;

const respond = ({
  text,
  stop_reason = "end_turn",
  model = PATCH_NOTES_MODEL,
}: FakeResponse) => ({
  model,
  stop_reason,
  stop_details: stop_reason === "refusal" ? { category: "cyber" } : null,
  content: [
    { type: "thinking", thinking: "", signature: "sig" },
    ...(text === undefined ? [] : [{ type: "text", text }]),
  ],
  usage: { input_tokens: 1000, output_tokens: 300 },
});

beforeEach(() => {
  mockCreate.mockReset();
});

describe("writeBuildSummary", () => {
  it("returns the model's text, with what it cost", async () => {
    mockCreate.mockResolvedValueOnce(
      respond({ text: "  New Blood Raider SKINs.\n" }),
    );

    await expect(writeBuildSummary(client, "the input")).resolves.toEqual({
      summary: "New Blood Raider SKINs.",
      model: PATCH_NOTES_MODEL,
      inputTokens: 1000,
      outputTokens: 300,
    });
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockCreate.mock.calls[0]?.[0]).toMatchObject({
      model: PATCH_NOTES_MODEL,
      system: PATCH_NOTES_SYSTEM_PROMPT,
      output_config: { effort: "medium" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages: [{ role: "user", content: "the input" }],
    });
  });

  it("records the fallback model when one answered", async () => {
    mockCreate.mockResolvedValueOnce(
      respond({ text: "Short.", model: "claude-opus-5" }),
    );
    await expect(writeBuildSummary(client, "x")).resolves.toMatchObject({
      model: "claude-opus-5",
    });
  });

  it("asks once more for a shorter text, keeping the first answer", async () => {
    const tooLong = "x".repeat(PATCH_NOTES_MAX_LENGTH + 1);
    mockCreate
      .mockResolvedValueOnce(respond({ text: tooLong }))
      .mockResolvedValueOnce(respond({ text: "Shorter." }));

    await expect(writeBuildSummary(client, "x")).resolves.toEqual({
      summary: "Shorter.",
      model: PATCH_NOTES_MODEL,
      inputTokens: 2000,
      outputTokens: 600,
    });
    const second = mockCreate.mock.calls[1]?.[0] as {
      messages: { role: string; content: unknown }[];
    };
    expect(second.messages).toHaveLength(3);
    expect(second.messages[1]?.role).toBe("assistant");
    expect(second.messages[2]).toEqual({
      role: "user",
      content: `That is ${PATCH_NOTES_MAX_LENGTH + 1} characters, and the card fits ${PATCH_NOTES_MAX_LENGTH}. Shorten it, keeping to the same rules.`,
    });
  });

  it("gives up after a second text that is too long", async () => {
    const tooLong = "x".repeat(PATCH_NOTES_MAX_LENGTH + 10);
    mockCreate.mockResolvedValue(respond({ text: tooLong }));

    await expect(writeBuildSummary(client, "x")).rejects.toThrow(
      `still ${PATCH_NOTES_MAX_LENGTH + 10} characters after 2 attempts`,
    );
    expect(mockCreate).toHaveBeenCalledTimes(2);
  });

  it("asks again when the answer has no text, and gives up after two", async () => {
    mockCreate.mockResolvedValue(respond({}));

    await expect(writeBuildSummary(client, "x")).rejects.toThrow(
      "no text after 2 attempts",
    );
    const second = mockCreate.mock.calls[1]?.[0] as {
      messages: { content: unknown }[];
    };
    expect(second.messages.at(-1)?.content).toBe("Write the blurb.");
  });

  it("throws a declined error, with what the request cost, on a refusal", async () => {
    mockCreate.mockResolvedValueOnce(
      respond({ text: "", stop_reason: "refusal" }),
    );

    const error = await writeBuildSummary(client, "x").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BuildSummaryDeclinedError);
    expect((error as Error).message).toContain(
      "declined to summarize this build (cyber)",
    );
    expect(error).toMatchObject({
      category: "cyber",
      usage: { model: expect.any(String) },
    });
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });
});
