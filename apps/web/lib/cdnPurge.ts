import { after } from "next/server";
import * as Sentry from "@sentry/nextjs";

import type { CdnPurger, CdnPurgeTarget } from "@jitaspace/cdn-purge";
import { cdnPurgerFromEnv } from "@jitaspace/cdn-purge";

import { CONFIG } from "~/config/constants";
import { env } from "~/env";

/**
 * Purges the CDN in front of a self-hosted deploy.
 *
 * On Vercel, `revalidateTag`/`revalidatePath` also clear Vercel's CDN, and a
 * deploy gets a fresh one, so none of this runs there: no CDN is configured
 * (see `cdnPurgerFromEnv` in `@jitaspace/cdn-purge` for the settings). Anywhere
 * else a CDN that caches HTML keeps its copy for the page's whole `s-maxage`,
 * up to a year for a fully static page, so the app purges it itself:
 *
 * - **After revalidating** (`/api/revalidate/*`), the pages it revalidated.
 *   Those routes must then **expire** what they revalidate rather than mark it
 *   stale (`"max"`): Next serves a stale page with its full `s-maxage` while
 *   the fresh one renders, so the CDN's first request after the purge would
 *   cache the old page again for days.
 * - **After a deploy**, the whole site: cached HTML names the previous build's
 *   `/_next/static` files, which the new build does not serve.
 */

function cdnPurger(): CdnPurger | undefined {
  return cdnPurgerFromEnv(env, CONFIG.SITE_URL);
}

/** Whether this deploy purges a CDN when it revalidates. */
export function isCdnPurgeEnabled(): boolean {
  return cdnPurger() !== undefined;
}

async function purgeAndReport(
  purger: CdnPurger,
  target: CdnPurgeTarget,
): Promise<void> {
  try {
    await purger.purge(target);
  } catch (error) {
    console.error(error);
    Sentry.captureException(error);
  }
}

/**
 * Purges the CDN once this response has been sent, if a CDN is configured.
 *
 * It must run after the response, not inside the route handler: Next applies a
 * handler's `revalidateTag`/`revalidatePath` calls only once the handler
 * returns, so a purge sent from inside it could let the CDN refetch the page
 * before it is expired. A failed purge is reported to Sentry and does not fail
 * the revalidation, which has already happened.
 */
export function purgeCdnAfterResponse(target: CdnPurgeTarget): void {
  const purger = cdnPurger();
  if (!purger) return;
  after(() => purgeAndReport(purger, target));
}

/**
 * How long after this server starts it purges the whole site. Long enough for
 * a rolling deploy to have retired the previous build's copy that ran beside
 * it: until then, the CDN can still cache that copy's pages. Every copy of the
 * server purges once, counted from its own start, so the last copy to start
 * covers the end of the rollout whatever its length. A restart without a new
 * build purges too, which costs only cache misses.
 */
export const PURGE_AFTER_START_DELAY_MS = 2 * 60 * 1000;

/** Schedules the post-deploy purge, if a CDN is configured. */
export function purgeCdnAfterStart(): void {
  const purger = cdnPurger();
  // `next dev` pointed at the production settings must not purge production.
  if (!purger || env.NODE_ENV !== "production") return;
  setTimeout(() => {
    void purgeAndReport(purger, { wholeSite: true });
  }, PURGE_AFTER_START_DELAY_MS).unref();
}
