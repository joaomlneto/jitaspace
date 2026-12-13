import * as Sentry from "@sentry/nextjs";

import { env } from "~/env";

export async function register() {
  if (env.NEXT_RUNTIME === "nodejs") {
    await import("./config/sentry.server.config");
    const { purgeCdnAfterStart } = await import("./lib/cdnPurge");
    purgeCdnAfterStart();
  }

  if (env.NEXT_RUNTIME === "edge") {
    await import("./config/sentry.edge.config");
  }
}

export const onRequestError = Sentry.captureRequestError;
