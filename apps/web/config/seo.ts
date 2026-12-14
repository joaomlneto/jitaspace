/**
 * Route prefixes crawlers are asked to stay out of.
 *
 * `robots.ts` publishes these as `Disallow` rules and `sitemap.ts` filters them
 * out of the sitemap. The two must agree: a URL that is advertised in the
 * sitemap *and* disallowed in robots.txt is a contradiction that Search Console
 * reports as an error, and it costs the whole sitemap credibility.
 *
 * Matching is by prefix — `/settings` also covers `/settings/anything`.
 *
 * Only pages with nothing to tell a search user belong here. A page that needs
 * a logged-in character is not one of them on that account alone: mail,
 * assets, skills and the rest introduce themselves to a logged-out visitor
 * (the `ScopeGuard` feature banner, or the page's own heading and intro) and
 * carry their own title, description and canonical URL, so they can be found
 * by what they do. They were all listed here until 2026-12, which left them in
 * search only as bare URLs ("Indexed, though blocked by robots.txt").
 */
export const CRAWLER_DISALLOWED_PATHS = [
  "/debug",
  "/login",
  "/settings",
] as const;

/** Whether `route` may appear in the sitemap, i.e. robots.txt does not block it. */
export function isCrawlable(route: string): boolean {
  return !CRAWLER_DISALLOWED_PATHS.some(
    (prefix) => route === prefix || route.startsWith(`${prefix}/`),
  );
}
