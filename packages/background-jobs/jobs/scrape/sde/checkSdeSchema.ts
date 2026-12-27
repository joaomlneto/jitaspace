import { deliveredNowhere, sdeSchemaDriftMessage } from "@jitaspace/discord";
import { fetchSdeText } from "@jitaspace/sde-client";
import sdeOpenApi from "@jitaspace/sde-client/openapi.json";

import type { FetchSdeText } from "./sdeSchemaDrift";
import { defineJob } from "../../../core";
import { notifyDiscord } from "../../../discord";
import { withSdeRetry } from "../../../helpers/refResolution";
import { getRedis } from "../../../kv";
import {
  changelogNotes,
  changelogSince,
  diffSdeSchemas,
  fetchLiveSdeSchema,
  hasSchemaDrift,
  isSdeReleasePending,
  schemaFromOpenApi,
} from "./sdeSchemaDrift";

/** Printed in the Discord message and the logs, so it is copy-pasteable. */
export const SDE_SCHEMA_REFRESH_COMMAND =
  "pnpm --filter @jitaspace/sde-client download-schema";

/** How long to wait for a release sde.evetech.net does not serve yet: 2 hours. */
const RELEASE_CHECK_MINUTES = 10;
const MAX_RELEASE_CHECKS = 12;

/**
 * One post per build, however often the check runs for it: an ingest that a
 * schema change breaks is retried every hour, and each run sends this job.
 */
const DRIFT_QUIET_SECONDS = 30 * 24 * 60 * 60;

/** A file of the SDE over HTTP as text, or null when it is not served. */
const fetchSdeFile: FetchSdeText = (path) =>
  withSdeRetry(`SDE ${path}`, (signal) => fetchSdeText(path, signal));

export interface CheckSdeSchemaEventPayload {
  data: {
    /**
     * The sde.evetech.net release to check, e.g. `20261217T111834Z`.
     * Defaults to the current one.
     */
    release?: string;
  };
}

/**
 * Compares the SDE's published JSON Schemas with the copy in
 * `@jitaspace/sde-client`'s `openapi.json`, which the client's types are
 * generated from, and reports any table or field CCP added, removed or retyped,
 * with CCP's own changelog notes for the builds since. See `sdeSchemaDrift.ts`
 * for why.
 *
 * Sent by `ingest-sde-all` for the release it ingests. It is a job of its own
 * so a failure here never fails the ingest. It reports and does not throw on
 * drift: an unknown field is harmless to the ingest until a job needs it, and
 * a change that does break a job already fails that job loudly.
 *
 * Reports once per build until that file is refreshed. Refresh it once the
 * ingest jobs handle the change: a new field stored, or a decision made to
 * leave it out. Type-check then shows what the change breaks in code that uses
 * the client.
 */
export const checkSdeSchema = defineJob<CheckSdeSchemaEventPayload["data"]>({
  id: "check-sde-schema",
  name: "Check the SDE schema for drift",
  description:
    "Compare the SDE's published JSON Schemas with the copy in @jitaspace/sde-client and report new, removed or changed tables and fields to Discord. Run automatically by ingest-sde-all.",
  trigger: { type: "event" },
  concurrencyLimit: 1,
  retries: 3,
  handler: async (ctx) => {
    const snapshot = schemaFromOpenApi(sdeOpenApi);
    const release = ctx.payload.release ?? "latest";
    let live = await fetchLiveSdeSchema(fetchSdeFile, release);
    let checks = 0;
    while (!live && (await isSdeReleasePending(fetchSdeFile, release))) {
      if (checks === MAX_RELEASE_CHECKS) {
        throw new Error(`sde.evetech.net has not published ${release} yet`);
      }
      checks++;
      ctx.logger.info(`SDE release ${release} is not out yet; waiting.`);
      await ctx.sleep("wait for the release", `${RELEASE_CHECK_MINUTES}m`);
      live = await fetchLiveSdeSchema(fetchSdeFile, release);
    }
    if (!live) {
      // sde.evetech.net keeps two releases, so newer builds have replaced this
      // one, and their own ingests run this check.
      ctx.logger.warn(
        `SDE release ${release} is no longer served; schema check skipped.`,
      );
      return { skipped: true as const, release };
    }

    const drift = diffSdeSchemas(snapshot.tables, live.tables);
    const changelog = changelogSince(live.changelog, snapshot.buildNumber).map(
      (entry) => ({
        date: entry.date,
        afterBuildNumber: entry.afterBuildNumber,
        notes: changelogNotes(entry),
      }),
    );
    const result = {
      buildNumber: live.buildNumber,
      release: live.release,
      snapshotBuildNumber: snapshot.buildNumber,
      ...drift,
      changelog,
    };

    if (!hasSchemaDrift(drift) && changelog.length === 0) {
      ctx.logger.info(
        `SDE build ${live.buildNumber} matches openapi.json (build ${snapshot.buildNumber}).`,
      );
      return { drift: false as const, ...result };
    }

    ctx.logger.warn(
      `SDE schema drift in build ${live.buildNumber}; refresh openapi.json with \`${SDE_SCHEMA_REFRESH_COMMAND}\` once handled.`,
      result,
    );

    const redis = await getRedis();
    const postedKey = `discord:sde-schema-drift:${live.buildNumber}:${snapshot.buildNumber}`;
    if (await redis.get(postedKey)) return { drift: true as const, ...result };

    const posted = await notifyDiscord(
      "sde-schema-drift",
      sdeSchemaDriftMessage({
        ...result,
        refreshCommand: SDE_SCHEMA_REFRESH_COMMAND,
      }),
    );
    if (posted && deliveredNowhere(posted)) {
      // Nothing checks this build again, so let the job's retries post it.
      throw new Error("Could not post the SDE schema drift to Discord");
    }
    if (posted?.sent) {
      await redis.set(postedKey, new Date().toISOString(), {
        expiration: { type: "EX", value: DRIFT_QUIET_SECONDS },
      });
    }
    return { drift: true as const, ...result };
  },
});
