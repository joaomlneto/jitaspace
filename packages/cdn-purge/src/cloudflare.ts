import type { CdnPurger, CdnPurgeTarget } from "./types";

export interface CloudflarePurgerOptions {
  zoneId: string;
  /** An API token with the "Cache Purge" permission on the zone. */
  apiToken: string;
  /** The site's origin, e.g. `https://www.jita.space`. Only its host is used. */
  siteUrl: string;
  /** Replaces the global `fetch`, for tests. */
  fetch?: typeof fetch;
}

/**
 * Most hosts or prefixes one purge request may carry on every plan. A purge by
 * hostname, by prefix or of everything is limited to 5 requests a minute per
 * account on the free plan (bursts of up to 25), so a larger list falls back to
 * purging the host in one request rather than splitting it.
 */
export const CLOUDFLARE_MAX_PREFIXES = 100;

const REQUEST_TIMEOUT_MS = 15_000;

type CloudflarePurgeBody = { hosts: string[] } | { prefixes: string[] };

/**
 * The `purge_cache` request body for a target.
 *
 * Prefixes are a host and a path, without a scheme. A prefix also purges the
 * query-string variants of the URLs under it, which matters because client-side
 * navigations fetch `?_rsc=…` URLs that the CDN caches apart from the page.
 * A prefix matches as a plain string, so `/alliance/1` also purges
 * `/alliance/12…`: a few extra cache misses, never a stale page.
 */
export function cloudflarePurgeBody(
  target: CdnPurgeTarget,
  siteHost: string,
): CloudflarePurgeBody {
  if (
    "wholeSite" in target ||
    target.pathPrefixes.length > CLOUDFLARE_MAX_PREFIXES
  ) {
    return { hosts: [siteHost] };
  }
  return { prefixes: target.pathPrefixes.map((path) => `${siteHost}${path}`) };
}

/** Purges through Cloudflare's `POST /zones/{zone}/purge_cache`. */
export function createCloudflarePurger(
  options: CloudflarePurgerOptions,
): CdnPurger {
  const siteHost = new URL(options.siteUrl).host;
  const fetchImpl = options.fetch ?? fetch;
  const endpoint = `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(options.zoneId)}/purge_cache`;

  return {
    name: "Cloudflare",
    async purge(target) {
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${options.apiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(cloudflarePurgeBody(target, siteHost)),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const result = (await response.json().catch(() => null)) as {
        success?: boolean;
        errors?: unknown;
      } | null;
      if (!response.ok || result?.success !== true) {
        throw new Error(
          `Cloudflare cache purge failed (HTTP ${response.status}): ${JSON.stringify(result?.errors ?? result)}`,
        );
      }
    },
  };
}
