/**
 * Writes a table's `customDescription` with Claude, one row at a time: what
 * the describe-* scripts and the describe-type-lists job share. A
 * {@link Describer} supplies what it describes, its prompt and effort, how to
 * build each input and check each answer.
 */
import type Anthropic from "@anthropic-ai/sdk";

import { prisma } from "../db";

/**
 * The model that writes every description. The API has no alias for "the latest
 * Opus": each id is one fixed model, so moving to a newer one is this line. Texts
 * already stored stay as they are until a script rewrites them.
 */
export const DESCRIPTION_MODEL = "claude-opus-5-6";

export interface Describer<I> {
  /** "effect", "attribute" or "type-list": the batch's custom_id prefix and log noun. */
  noun: string;
  /** The table and id column `write` updates. */
  table: "DogmaEffect" | "DogmaAttribute" | "TypeList";
  idColumn: "effectId" | "attributeId" | "typeListId";
  effort: "medium" | "high";
  systemPrompt: string;
  idOf: (input: I) => number;
  /** What the model reads: the input without anything it must not see. */
  userContent: (input: I) => unknown;
  /** Why a description must be redone, or null when it is fine. */
  check: (text: string, input: I) => string | null;
  loadInputs: (ids: number[]) => Promise<I[]>;
  candidateIds: (includeDescribed: boolean) => Promise<number[]>;
}

export interface Description {
  id: number;
  description: string;
}

export function requestParams<I>(d: Describer<I>, input: I) {
  return {
    model: DESCRIPTION_MODEL,
    // Thinking counts towards this too, and high effort thinks longer.
    max_tokens: 16000,
    output_config: { effort: d.effort },
    system: [
      {
        type: "text" as const,
        text: d.systemPrompt,
        cache_control: { type: "ephemeral" as const },
      },
    ],
    messages: [
      {
        role: "user" as const,
        content: JSON.stringify(d.userContent(input)),
      },
    ],
  };
}

export const textOf = (content: { type: string; text?: string }[]) =>
  content
    .flatMap((b) => (b.type === "text" && b.text ? [b.text] : []))
    .join("")
    .trim();

/** One row, now, with server-side fallbacks and one retry on a problem. */
export async function describeNow<I>(
  client: Anthropic,
  d: Describer<I>,
  input: I,
): Promise<string | null> {
  const params = requestParams(d, input);
  const message = await client.beta.messages.create({
    ...params,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
  });
  if (message.stop_reason === "refusal") return null;
  const first = textOf(message.content);
  const problem = d.check(first, input);
  if (!problem) return first;
  const retry = await client.beta.messages.create({
    ...params,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    messages: [
      ...params.messages,
      { role: "assistant", content: message.content },
      {
        role: "user",
        content: `That has ${problem}. Rewrite it following every rule.`,
      },
    ],
  });
  const second = retry.stop_reason === "refusal" ? "" : textOf(retry.content);
  return d.check(second, input) ? null : second;
}

/**
 * Stores descriptions and returns how many rows it wrote. Rows that already
 * have one keep it, unless `overwrite`. One `UPDATE … FROM (VALUES …)` per
 * chunk rather than a row-by-row transaction, which runs past Prisma's
 * interactive-transaction timeout.
 */
export async function writeDescriptions<I>(
  d: Describer<I>,
  descriptions: Description[],
  { overwrite = false }: { overwrite?: boolean } = {},
): Promise<number> {
  let written = 0;
  // Chunk by chunk on purpose: one statement at a time keeps the load low.
  for (let i = 0; i < descriptions.length; i += 500) {
    const chunk = descriptions.slice(i, i + 500);
    const values = chunk
      .map((_, j) => `($${2 * j + 1}::int, $${2 * j + 2}::text)`)
      .join(", ");
    written += await prisma.$executeRawUnsafe(
      `UPDATE "${d.table}" AS t SET "customDescription" = v.d
       FROM (VALUES ${values}) AS v(id, d)
       WHERE t."${d.idColumn}" = v.id${overwrite ? "" : ' AND t."customDescription" IS NULL'}`,
      ...chunk.flatMap((r) => [r.id, r.description]),
    );
  }
  return written;
}
