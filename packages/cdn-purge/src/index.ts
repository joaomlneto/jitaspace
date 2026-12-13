import type { CdnPurger } from "./types";
import { createCloudflarePurger } from "./cloudflare";

export type { CdnPurger, CdnPurgeTarget } from "./types";
export {
  CLOUDFLARE_MAX_PREFIXES,
  cloudflarePurgeBody,
  createCloudflarePurger,
} from "./cloudflare";
export type { CloudflarePurgerOptions } from "./cloudflare";

/**
 * The settings every supported CDN reads. Each CDN needs all of its own; a CDN
 * with none of them set is not in use. Add a CDN by adding its settings here
 * and a branch to {@link cdnPurgerFromEnv}.
 */
export interface CdnPurgeEnv {
  CLOUDFLARE_ZONE_ID?: string;
  CLOUDFLARE_API_TOKEN?: string;
}

/**
 * The purger for whichever CDN `env` configures, or `undefined` when none is:
 * a host whose platform purges its own CDN (Vercel) or that has no CDN in
 * front of it.
 */
export function cdnPurgerFromEnv(
  env: CdnPurgeEnv,
  siteUrl: string,
): CdnPurger | undefined {
  if (env.CLOUDFLARE_ZONE_ID && env.CLOUDFLARE_API_TOKEN) {
    return createCloudflarePurger({
      zoneId: env.CLOUDFLARE_ZONE_ID,
      apiToken: env.CLOUDFLARE_API_TOKEN,
      siteUrl,
    });
  }
  return undefined;
}
