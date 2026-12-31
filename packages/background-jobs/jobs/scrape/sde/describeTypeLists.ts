import Anthropic from "@anthropic-ai/sdk";
import pLimit from "p-limit";

import { defineJob, NonRetriableError } from "../../../core";
import { env } from "../../../env";
import {
  describeNow,
  writeDescriptions,
} from "../../../helpers/describeWithClaude";
import { typeListDescriber } from "../../../helpers/typeListDescriber";

export interface DescribeTypeListsEventPayload {
  data: Record<string, never>;
}

/**
 * The most lists one run describes. An SDE release changes a few; hundreds
 * without a description means a new database, which is a job for the script
 * (half the price, and somebody decides to spend it).
 */
export const MAX_LISTS_PER_RUN = 50;

/** How many lists are with Claude at a time. */
const CONCURRENCY = 4;

/**
 * Writes `TypeList.customDescription` for the lists that have none: the ones
 * the last SDE ingest added, and the ones it changed (`ingest-sde-type-lists`
 * clears those). Same model, prompt and checks as the script of the same name.
 *
 * Sent by `ingest-sde-all` once every table is on the new build, because a
 * description is also written from the list's members and uses. Each text is
 * stored as soon as it is ready, so a retry only does what is left. A list
 * whose text fails the checks twice stays without one until the next run.
 */
export const describeTypeLists = defineJob<
  DescribeTypeListsEventPayload["data"]
>({
  id: "describe-type-lists",
  name: "Describe new and changed type lists",
  description:
    "Write an AI description for every type list without one. Run automatically after ingest-sde-all.",
  trigger: { type: "event" },
  singleton: true,
  retries: 2,
  maxDurationSeconds: 3600,
  handler: async (ctx) => {
    const candidates = await typeListDescriber.candidateIds(false);
    if (candidates.length === 0) return { described: [], failed: [], left: 0 };
    if (!env.ANTHROPIC_API_KEY) {
      throw new NonRetriableError(
        `ANTHROPIC_API_KEY is not set, so ${candidates.length} type lists have no description.`,
      );
    }
    const ids = candidates.slice(0, MAX_LISTS_PER_RUN);
    const left = candidates.length - ids.length;
    if (left > 0) {
      ctx.logger.warn(
        `describe-type-lists: ${left} more lists need a description than one run writes. Run the describe-type-lists script for them.`,
      );
    }

    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
    const limit = pLimit(CONCURRENCY);
    const described: number[] = [];
    const failed: number[] = [];
    const errors: unknown[] = [];
    await Promise.all(
      (await typeListDescriber.loadInputs(ids)).map((input) =>
        limit(async () => {
          const id = typeListDescriber.idOf(input);
          try {
            const description = await describeNow(
              client,
              typeListDescriber,
              input,
            );
            if (description === null) {
              failed.push(id);
              return;
            }
            await writeDescriptions(typeListDescriber, [{ id, description }]);
            described.push(id);
          } catch (error) {
            errors.push(error);
          }
        }),
      ),
    );

    if (failed.length > 0) {
      ctx.logger.warn("describe-type-lists: no usable description", { failed });
    }
    // Before any error is thrown: what was written should show either way.
    if (described.length > 0) await ctx.send("revalidate-sde-cache", {});
    if (errors.length > 0) throw errors[0];
    return { described, failed, left };
  },
});
