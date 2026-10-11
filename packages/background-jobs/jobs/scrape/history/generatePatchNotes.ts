import { defineJob } from "../../../core";
import { env } from "../../../env";
import { postWebAppRevalidation } from "../../../helpers/postWebAppRevalidation";

/**
 * The web app's route runs for at most 300 s (its `maxDuration`); wait a little
 * longer than that for its answer.
 */
const ROUTE_TIMEOUT_MS = 310_000;

/**
 * Asks the web app to write the patch-notes text for the newest EVE builds that
 * have none yet. The work happens in the web app's
 * `/api/patch-notes/generate`, which alone can read both the build-history
 * database and the names the build pages show; this job only runs it on a
 * schedule.
 *
 * Hourly, so a new build is described within the hour of it reaching the
 * history database. A run with nothing to do is one cheap query in the web
 * app and no model call.
 */
export const generatePatchNotes = defineJob<Record<string, never>>({
  id: "generate-patch-notes",
  name: "Generate patch notes for new EVE builds",
  description:
    "Have the web app write the home page's patch-notes text for the newest builds without one",
  trigger: { type: "cron", cron: "TZ=UTC 50 * * * *" },
  singleton: true,
  // A failed run is retried by the next hourly one, which picks up the same
  // builds; retrying sooner would only repeat the model calls that failed.
  retries: 0,
  maxDurationSeconds: 360,
  handler: async (ctx) => {
    const url = await postWebAppRevalidation({
      siteUrl: env.NEXT_PUBLIC_SITE_URL,
      cronSecret: env.CRON_SECRET,
      path: "/api/patch-notes/generate",
      timeoutMs: ROUTE_TIMEOUT_MS,
    });
    ctx.logger.info(`Generated patch notes at ${url}`);
    return { url };
  },
});
