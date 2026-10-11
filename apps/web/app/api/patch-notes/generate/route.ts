import { revalidateTag } from "next/cache";
import Anthropic from "@anthropic-ai/sdk";

import { env } from "~/env";
import { isCronAuthorized } from "~/lib/cronAuth";
import { prisma } from "~/lib/db";
import {
  generateMissingBuildSummaries,
  PATCH_NOTES_CACHE_TAG,
} from "~/lib/patch-notes";

/**
 * How far back a run looks for builds without a summary. The card only ever
 * shows the newest build; the rest are slack for a run that failed or a week
 * of several builds.
 */
const LOOKBACK = 10;

/** Builds summarized per run (~5–10 s each with Opus), the rest next run. */
const LIMIT = 5;

// Up to LIMIT model calls, two at a time, each possibly retried once.
export const maxDuration = 300;

/**
 * Writes the patch-notes text for the newest builds that have none yet, and
 * marks the cached summary reads stale so the home page's card picks them up.
 * Called hourly by the `generate-patch-notes` background job with
 * `Authorization: Bearer <CRON_SECRET>`.
 *
 * Answers 503 when `ANTHROPIC_API_KEY` is unset, and 502 when every build it
 * tried failed (so the job's run fails and is reported); a partial failure is a
 * 200 that lists what failed, and those builds are tried again next run.
 */
export async function POST(request: Request): Promise<Response> {
  if (!isCronAuthorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!env.ANTHROPIC_API_KEY) {
    return Response.json(
      { error: "ANTHROPIC_API_KEY is not set" },
      { status: 503 },
    );
  }

  const run = await generateMissingBuildSummaries({
    db: prisma,
    anthropic: new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }),
    lookback: LOOKBACK,
    limit: LIMIT,
  });
  if (run.generated.length > 0) revalidateTag(PATCH_NOTES_CACHE_TAG, "max");

  const allFailed = run.failed.length > 0 && run.generated.length === 0;
  return Response.json(run, { status: allFailed ? 502 : 200 });
}
