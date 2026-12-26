import type Anthropic from "@anthropic-ai/sdk";

import {
  PATCH_NOTES_MAX_LENGTH,
  PATCH_NOTES_MODEL,
  PATCH_NOTES_SYSTEM_PROMPT,
} from "~/lib/patch-notes-prompt";

export interface GeneratedSummary {
  summary: string;
  /** The model that answered, which a refusal fallback can change. */
  model: string;
  inputTokens: number;
  outputTokens: number;
}

/**
 * The model declined to summarize a build, even after the API's server-side
 * fallback. Carries what the request cost, so the refusal can be stored and not
 * asked again.
 */
export class BuildSummaryDeclinedError extends Error {
  constructor(
    readonly category: string | null,
    readonly usage: Omit<GeneratedSummary, "summary">,
  ) {
    super(
      `The model declined to summarize this build (${category ?? "no category"}).`,
    );
    this.name = "BuildSummaryDeclinedError";
  }
}

/** Requests per build: the first, plus one asking for a shorter text. */
const ATTEMPTS = 2;

/**
 * Asks the model for one build's patch-notes text, given
 * {@link patchNotesInput}'s rendering of its change list.
 *
 * The prompt asks for at most {@link PATCH_NOTES_MAX_LENGTH} characters, and
 * the card cannot show more: text that runs over (or comes back empty) is sent
 * back once with a request to shorten it, and a second miss throws. A refusal
 * throws {@link BuildSummaryDeclinedError}.
 *
 * Server-side fallbacks are on: if the model declines, the API re-runs the
 * request on a fallback model in the same call, and `model` records which one
 * answered.
 */
export async function writeBuildSummary(
  client: Anthropic,
  input: string,
): Promise<GeneratedSummary> {
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    { role: "user", content: input },
  ];
  let inputTokens = 0;
  let outputTokens = 0;
  let lastLength = 0;

  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const res = await client.beta.messages.create({
      model: PATCH_NOTES_MODEL,
      max_tokens: 4000,
      system: PATCH_NOTES_SYSTEM_PROMPT,
      output_config: { effort: "medium" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages,
    });
    inputTokens += res.usage.input_tokens;
    outputTokens += res.usage.output_tokens;

    if (res.stop_reason === "refusal") {
      throw new BuildSummaryDeclinedError(res.stop_details?.category ?? null, {
        model: res.model,
        inputTokens,
        outputTokens,
      });
    }
    const text = res.content
      .flatMap((block) => (block.type === "text" ? [block.text] : []))
      .join("")
      .trim();
    if (text && text.length <= PATCH_NOTES_MAX_LENGTH) {
      return { summary: text, model: res.model, inputTokens, outputTokens };
    }

    lastLength = text.length;
    messages.push(
      { role: "assistant", content: res.content },
      {
        role: "user",
        content: text
          ? `That is ${text.length} characters, and the card fits ${PATCH_NOTES_MAX_LENGTH}. Shorten it, keeping to the same rules.`
          : "Write the blurb.",
      },
    );
  }
  throw new Error(
    lastLength
      ? `The summary was still ${lastLength} characters after ${ATTEMPTS} attempts (limit ${PATCH_NOTES_MAX_LENGTH}).`
      : `The model returned no text after ${ATTEMPTS} attempts.`,
  );
}
