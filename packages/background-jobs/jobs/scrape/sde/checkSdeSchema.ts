import { sdeSchemaDriftMessage } from "@jitaspace/discord";
import sdeOpenApi from "@jitaspace/sde-client/openapi.json";

import { defineJob } from "../../../core";
import { notifyDiscord } from "../../../discord";
import { fetchSdeText } from "../../../helpers/sdeHttp";
import {
  changelogNotes,
  changelogSince,
  diffSdeSchemas,
  fetchLiveSdeSchema,
  hasSchemaDrift,
  schemaFromOpenApi,
} from "./sdeSchemaDrift";

/** Printed in the Discord message and the logs, so it is copy-pasteable. */
export const SDE_SCHEMA_REFRESH_COMMAND =
  "pnpm --filter @jitaspace/sde-client download-schema";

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
 * Reports on every build until that file is refreshed. Refresh it once the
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
    const live = await fetchLiveSdeSchema(fetchSdeText, release);
    if (!live) {
      // sde.evetech.net keeps two releases; a newer build is being published,
      // and its own ingest will run this check again.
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
    await notifyDiscord(
      "sde-schema-drift",
      sdeSchemaDriftMessage({
        ...result,
        refreshCommand: SDE_SCHEMA_REFRESH_COMMAND,
      }),
    );
    return { drift: true as const, ...result };
  },
});
