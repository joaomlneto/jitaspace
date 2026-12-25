import * as Sentry from "@sentry/nextjs";

import { env } from "~/env";

export async function register() {
  if (env.NEXT_RUNTIME === "nodejs") {
    await import("./config/sentry.server.config");
    const { purgeCdnAfterStart } = await import("./lib/cdnPurge");
    purgeCdnAfterStart();

    // Tell Discord the site was updated. Not awaited: startup must not wait on
    // Redis, GitHub or Discord. Skipped while `next build` prerenders.
    if (
      env.DISCORD_ANNOUNCE_DEPLOYS === "1" &&
      env.NEXT_PHASE !== "phase-production-build"
    ) {
      import("./lib/announceDeploy")
        .then(({ announceDeploy }) => announceDeploy())
        .catch((error: unknown) => Sentry.captureException(error));
    }
  }

  if (env.NEXT_RUNTIME === "edge") {
    await import("./config/sentry.edge.config");
  }
}

export const onRequestError = Sentry.captureRequestError;
