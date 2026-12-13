/**
 * What to purge from the CDN.
 *
 * - `wholeSite`: every cached URL on the site's host. Other hosts that share
 *   the CDN account (an image server, say) keep their cache.
 * - `pathPrefixes`: every cached URL on the site's host whose path starts with
 *   one of these, query-string variants included. Each starts with `/`.
 */
export type CdnPurgeTarget = { wholeSite: true } | { pathPrefixes: string[] };

/** A CDN that can drop what it has cached for the site. */
export interface CdnPurger {
  /** The CDN's name, for logs and error messages. */
  readonly name: string;
  /** Sends the purge. Resolves once the CDN accepts it; throws if it does not. */
  purge(target: CdnPurgeTarget): Promise<void>;
}
