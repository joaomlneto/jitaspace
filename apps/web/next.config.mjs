import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { HTML_LIMITED_BOT_UA_RE } from "next/dist/shared/lib/router/utils/is-bot.js";
import { withCache } from "@mrjasonroy/cache-components-cache-handler";
import { withSentryConfig } from "@sentry/nextjs/config";
import { withBotId } from "botid/next/config";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
/**
 * Run `build` or `dev` with `SKIP_ENV_VALIDATION` to skip env validation.
 * This is especially useful for Docker builds and Linting.
 */
if (!process.env.SKIP_ENV_VALIDATION) {
  await jiti.import("./env");
}

/**
 * Content-Security-Policy for the web app.
 *
 * IMPORTANT: this is shipped **report-only** — it is sent as the
 * `Content-Security-Policy-Report-Only` header (see `headers()` below), so the
 * browser reports violations WITHOUT blocking anything. This lets us observe
 * real-world violations against actual traffic before switching to an enforced
 * policy.
 *
 * Reports go to Sentry's Security ("CSP") endpoint, derived from the browser
 * DSN in `instrumentation-client.ts`. NOTE: this is deliberately NOT the
 * tunnel route. That route is Sentry's envelope *tunnel* (`tunnelRoute`
 * below) — it only understands the SDK's envelope transport format and would
 * reject `application/csp-report` payloads, so browser CSP reports must be sent
 * to the Security endpoint directly. It is cross-origin, so ad-blockers may drop
 * a fraction of reports; acceptable for a report-only sampling phase. If we need
 * ad-blocker-resistant capture later, add a same-origin `/api/csp-report` route
 * that forwards to this endpoint.
 *
 * Path to an *enforced* policy (a separate, future task — do NOT enable here):
 *   1. Generate a per-request nonce in `middleware.ts`.
 *   2. Thread that nonce through every Next.js `<Script>` and inline `<style>`
 *      tag (e.g. `<Script nonce={nonce}>`, `<style nonce={nonce}>`).
 *   3. Replace `'unsafe-inline'` with `'nonce-<value>'` below, then rename the
 *      header from `Content-Security-Policy-Report-Only` to
 *      `Content-Security-Policy` (and drop `'unsafe-inline'`).
 *   4. Keep `connect-src` / `img-src` in sync as new external origins are added
 *      — the report-only phase exists precisely to surface anything missing
 *      before it can break a page.
 *
 * Origins allow-listed below are the ones the app legitimately talks to from the
 * browser:
 *   - img:     EVE image CDNs (`images.evetech.net`, `web.ccpgamescdn.com`) and
 *              the item-icon host (`icons.jita.space`).
 *   - script:  Google Tag Manager, Cloudflare Web Analytics.
 *   - font:    none — the app loads no web fonts.
 *   - worker:  `blob:` for Sentry Session Replay's compression Web Worker.
 *   - connect: data the client-side hooks (React Query / SWR) fetch directly —
 *              the EVE data plane (ESI, CCP's SDE over HTTP, the EVE-Kill / EVE
 *              Tycoon / Fuzzwork market APIs, and the zKillboard killmail API),
 *              `images.evetech.net` (also fetched as JSON to choose an image
 *              variant, so it's in `connect-src` as well as `img-src`), Google
 *              Analytics. The same-origin Sentry (tunnel route) and PostHog
 *              (`/ingest`) proxies are covered by `'self'` — a CSP source can't
 *              be a bare path (browsers ignore it with a console error), so
 *              they aren't listed. (`report-uri` is exempt from `connect-src`,
 *              so the Sentry ingest host isn't listed here either.)
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  // Defense-in-depth (OWASP-recommended), both safe — the app uses neither a
  // `<base>` tag nor `<object>`/`<embed>`. `base-uri` can't be constrained by
  // any other directive, so pin it to block `<base href>` hijacking; `object-src
  // 'none'` shuts off legacy plugin embedding vectors.
  "base-uri 'self'",
  "object-src 'none'",
  "img-src 'self' https://images.evetech.net https://web.ccpgamescdn.com https://icons.jita.space https://www.googletagmanager.com data:",
  // FUTURE WORK: `'unsafe-inline'` is unavoidable here until we emit a
  // per-request nonce (Next.js injects inline bootstrap scripts; GTM is loaded
  // from googletagmanager.com). Removing it is the goal of the nonce migration
  // described above.
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.googletagmanager.com https://static.cloudflareinsights.com",
  // Mantine emits inline styles; same per-request-nonce caveat as script-src.
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  // Sentry Session Replay (enabled in instrumentation-client.ts) compresses
  // events in a Web Worker loaded from a `blob:` URL. Without this it falls back
  // to default-src 'self', which blocks the blob worker.
  "worker-src 'self' blob:",
  // Browser-side data fetches (client-side React Query / SWR hooks): the EVE
  // data plane — ESI, EVE-Kill / EVE Tycoon / Fuzzwork market, and the
  // zKillboard killmail API (kill page + Travel panel) — plus
  // images.evetech.net, which is also fetched as JSON to choose an image variant
  // and so needs connect-src in addition to img-src. Then Google Analytics
  // (incl. regional `*.google-analytics.com` collectors, plus the Google tag's
  // `www.googletagmanager.com/td` requests, sent as fetch/beacon calls and so
  // needing connect-src as well as img-src). The same-origin Sentry
  // (tunnel route) and PostHog (`/ingest`) proxies are covered by 'self'; don't
  // list them as bare paths, which aren't valid CSP sources and are ignored with
  // a console error on every page load. Static EVE reference data the browser
  // still needs comes from CCP's SDE over HTTP (`sde.evetech.net`), read by the
  // `@jitaspace/hooks` universe hooks through `@jitaspace/sde-client`.
  "connect-src 'self' https://esi.evetech.net https://sde.evetech.net https://eve-kill.com https://evetycoon.com https://market.fuzzwork.co.uk https://images.evetech.net https://zkillboard.com https://www.google-analytics.com https://*.google-analytics.com https://www.googletagmanager.com https://www.google.com https://cloudflareinsights.com",
  "frame-ancestors 'none'",
  // Sentry Security (CSP) endpoint derived from the browser DSN — see the note
  // above on why this is NOT the Sentry tunnel. TODO: `report-uri` is
  // deprecated in favour of the Reporting API (`Reporting-Endpoints` +
  // `report-to`); migrate when we move to an enforced policy.
  "report-uri https://o4507086334001152.ingest.de.sentry.io/api/4507086337540176/security/?sentry_key=8ce4a77ec56a1b9fa5c8081b394c3636",
].join("; ");

/**
 * User agents that get metadata rendered *into* `<head>` and blocked on, rather
 * than streamed into the body for the client to hoist.
 *
 * Next sorts crawlers two ways (`shared/lib/router/utils/is-bot.js`): bots that
 * only read HTML match `HTML_LIMITED_BOT_UA_RE` and get blocking metadata,
 * while `HEADLESS_BROWSER_BOT_UA_RE` — `/Googlebot(?!-)|Googlebot$/i`, i.e. the
 * main search crawler alone — is assumed to execute JavaScript and is left on
 * the streaming path.
 *
 * That split breaks the crawler it was meant to accommodate. Measured on
 * production 2026-09-02: `curl -A "Googlebot/2.1" .../type/587` returned zero
 * `<title>`, zero `<meta name="description">`, zero `og:` tags and one
 * `$RX("B:0",…)` rejected boundary — on every dynamic route, i.e. ~69,900 of
 * 69,924 sitemap URLs. bingbot, `Google-InspectionTool` and every other UA on
 * the list below got all of them inside `<head>`. Membership in this list is
 * the only thing that separates the two outcomes, so that is what the fix
 * changes. Don't reason about the internals from `base-server.js`: the built
 * lambda Vercel runs comes from `build/templates/app-page.js`, whose
 * `serveStreamingMetadata` line differs from the self-hosted path.
 *
 * Verify on the DEPLOYED site — no local check can prove this, because
 * self-hosted `next start` already serves Googlebot blocking metadata:
 *   curl -A "Googlebot/2.1" https://www.jita.space/type/587 | grep -c '<title>'
 *
 * Do NOT check this with Search Console's URL Inspection: it requests as
 * `Google-InspectionTool`, which already matches `Google-[\w-]+` below and so
 * always took the working path — it showed a correct title throughout.
 *
 * SECOND EFFECT, and the reason not to extend this list casually: `next build`
 * also compiles this exact regex into the prerender manifest's `bypassFor`
 * (`build/index.js`, "selectively bypass the static cache and invoke the lambda
 * directly"), which Vercel enforces as a CDN cache bypass. Measured the same
 * day on `/type/587`: bingbot and Discordbot — both on the list — get
 * `x-vercel-cache: BYPASS`, `age: 0`; Googlebot and Chrome get `HIT`. So this
 * line also moves Googlebot's entire crawl from the CDN to the origin. That is
 * inherent rather than incidental — one shared CDN entry cannot carry per-UA
 * metadata placement — and it is affordable here because the lambda still
 * answers from the `"use cache"` data cache rather than the database (measured
 * TTFB 0.18s on the bypass path vs 0.08–0.19s on a CDN hit). What it does cost
 * is the CDN copy that otherwise shields a crawler from a database outage
 * (see the `"use cache"` section of CLAUDE.md), so revisit if Search Console's
 * Crawl stats ever show Googlebot requesting at a rate the origin feels.
 *
 * Extending Next's own list rather than replacing it, so the ~25 other bots it
 * covers keep working; a Next upgrade that moves this module fails the build
 * loudly instead of silently reverting the fix.
 */
const htmlLimitedBots = new RegExp(
  `${HTML_LIMITED_BOT_UA_RE.source}|Googlebot(?!-)|Googlebot$`,
);

/** @type {import("next").NextConfig} */
const config = {
  reactStrictMode: true,
  cacheComponents: true,
  htmlLimitedBots,
  // Lets a dynamic route cache pages for params its `generateStaticParams` did
  // not list (ISR): the first request renders the page in the background, later
  // ones are served from the cache. Only routes with `generateStaticParams` get
  // that upgrade (`/history/build/[build]` is the reference; see its page.tsx). Other
  // dynamic routes still take a changed internal cache key, but checked under
  // `next start` (`/category`, and `/history/type` while it existed) they
  // respond as before. Without
  // this, a route with `generateStaticParams` silently re-renders unlisted
  // params on every request. Re-check it on upgrade: request a build page
  // twice and expect `x-nextjs-cache: HIT` from `next start`.
  //
  // Next 16.4 removed `experimental.partialFallbacks`. The fallback-shell
  // upgrade is now gated on top-level `partialPrefetching` (see
  // `app-page-runtime`: `nextConfig.partialPrefetching && …`). The flag also
  // makes `<Link prefetch={true}>` fetch only a route's static parts. No link
  // in this app passes `prefetch={true}`: HoverPrefetchLink uses `null`/`false`.
  partialPrefetching: true,

  /** Enables hot reloading for local packages without a build step */
  transpilePackages: [
    "@jitaspace/auth",
    "@jitaspace/auth-utils",
    "@jitaspace/datatable",
    "@jitaspace/datatable-common",
    "@jitaspace/datatable-mantine",
    "@jitaspace/datatable-tanstack",
    "@jitaspace/db",
    "@jitaspace/discord",
    "@jitaspace/esi-metadata",
    "@jitaspace/esi-client",
    "@jitaspace/eve-components",
    "@jitaspace/eve-icons",
    "@jitaspace/hooks",
    "@jitaspace/kv",
    "@jitaspace/sde-client",
    "@jitaspace/sde-utils",
    "@jitaspace/ship-tree",
    "@jitaspace/solar-system-map",
    "@jitaspace/tiptap-eve",
    "@jitaspace/ui",
    "@jitaspace/utils",
    // nuqs is ESM-only. This entry exists SOLELY for next/jest: it's the only
    // lever that carves nuqs out of jest's transformIgnorePatterns (jest.config.ts
    // can append to that list but not relax it), so jest can down-compile the ESM.
    // The Next build/dev bundler consumes nuqs's ESM fine without this.
    "nuqs",
    // Same reason: @jitaspace/db-builds is an ESM-only npm package (published
    // by jovespace), and suites that render history-backed routes without
    // mocking it (typePage, routeLoadingFallback) need jest to down-compile it.
    "@jitaspace/db-builds",
    // Same reason again: TanStack Table v9 ships ESM only. Its store
    // dependencies (@tanstack/store, @tanstack/react-store) still ship CJS.
    "@tanstack/react-table",
    "@tanstack/table-core",
    // Same reason again: d3 v3 modules are ESM only (d3-force lays out the
    // status page's database diagram; the rest are its dependencies).
    "d3-force",
    "d3-dispatch",
    "d3-quadtree",
    "d3-timer",
  ],

  /** Avoid bundling server-only worker dependencies */
  serverExternalPackages: ["bull"],

  /** We already do typechecking as separate tasks in CI */
  typescript: { ignoreBuildErrors: !!process.env.CI },

  /** Allow images from CCP CDN */
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "web.ccpgamescdn.com",
      },
      {
        protocol: "https",
        hostname: "images.evetech.net",
      },
    ],
  },

  rewrites: async () => ({
    // `beforeFiles`, because Next reserves `/sitemap.xml` for the
    // `app/sitemap.ts` metadata convention. With `generateSitemaps()` the real
    // pages live at `/sitemap/{n}.xml` and that reserved route only 404s, but
    // it still wins against an `afterFiles` rewrite — and a route handler at
    // `app/sitemap.xml/` fails the build outright with "Conflicting route and
    // metadata". This hands the conventional path to the index handler.
    beforeFiles: [
      { source: "/sitemap.xml", destination: "/sitemap-index.xml" },
    ],
    afterFiles: [
      {
        source: "/ingest/static/:path*",
        destination: "https://eu-assets.i.posthog.com/static/:path*",
      },
      {
        source: "/ingest/array/:path*",
        destination: "https://eu-assets.i.posthog.com/array/:path*",
      },
      {
        source: "/ingest/:path*",
        destination: "https://eu.i.posthog.com/:path*",
      },
      {
        // Market groups have no page of their own, but `MarketGroupAnchor`
        // links to /market-group/<id> — from every type page and from the
        // market breadcrumbs — so without this every one of those links is a
        // 404. Serve the market browser instead. Its path parser only matches
        // /market/<typeId> (page.client.tsx:38), so the id is simply ignored
        // and the default view renders. Swap this for a real route if market
        // groups ever get a page of their own.
        source: "/market-group/:marketGroupId",
        destination: "/market",
      },
    ],
  }),
  skipTrailingSlashRedirect: true,

  redirects: async () => [
    {
      // /wallet/character and /wallet/corporation were separate pages; /wallet
      // now shows every readable character and corporation wallet in one table.
      // A redirect rather than a deletion because these are user-visible URLs
      // that have been in the nav and may be bookmarked. Permanent: the old
      // pages are gone for good.
      source: "/wallet/:section(character|corporation)",
      destination: "/wallet",
      permanent: true,
    },
    {
      // Same story for contacts: /contacts now merges every readable
      // character, corporation and alliance contact list into one table.
      source: "/contacts/:section(character|corporation|alliance)",
      destination: "/contacts",
      permanent: true,
    },
    {
      // Contracts moved from /contract/<id> to /contracts/<id>, next to the
      // /contracts browser. In-game contract links in old EveMail rendered as
      // /contract/<id>, so the old form keeps working.
      source: "/contract/:contractId",
      destination: "/contracts/:contractId",
      permanent: true,
    },
    {
      // Deep-link to a specific tab on a type page: /type/<id>/<tab> sends the
      // browser to the canonical /type/<id>?tab=<tab>, which selects that tab.
      // Unrecognised tab names are harmless — the page falls back to Overview.
      source: "/type/:typeId/:tab",
      destination: "/type/:typeId?tab=:tab",
      permanent: false,
    },
  ],

  headers: async () => [
    {
      // Baseline hardening headers — safe to send on every response, including
      // /api/* (they don't constrain programmatic JSON consumers of the API).
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        // DENY (not SAMEORIGIN) to match the CSP `frame-ancestors 'none'` — the
        // app embeds none of its own pages in frames, so deny framing outright.
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        {
          key: "Permissions-Policy",
          value: "camera=(), microphone=(), geolocation=()",
        },
      ],
    },
    {
      // HSTS + CSP are browser-oriented directives that have no effect on
      // programmatic (non-browser) API consumers, so we scope them to page
      // routes and keep /api/* responses header-light. The negative lookahead
      // matches every path EXCEPT those starting with `api/` (it still matches
      // the site root `/` and all page routes).
      source: "/((?!api/).*)",
      headers: [
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains; preload",
        },
        {
          // Report-only for now — see the `contentSecurityPolicy` doc comment
          // above for why and for the path to an enforced policy.
          key: "Content-Security-Policy-Report-Only",
          value: contentSecurityPolicy,
        },
      ],
    },
  ],

  env: {
    NEXT_PUBLIC_MODIFIED_DATE: getModifiedDate(),
    DEPLOYED_COMMIT: getDeployedCommit(),
  },
};

/**
 * Timestamp surfaced as "Website Updated On" on the status page.
 *
 * Derived from the deployed commit's git committer date rather than
 * `new Date()`. A wall-clock timestamp is non-deterministic, so Turborepo /
 * Vercel build caching would restore a previously-built `.next` artifact — with
 * its stale inlined date — on every cache hit, and `next build` (hence this
 * file) never re-runs to refresh it. The commit date is stable per revision, so
 * it only moves when the site's code actually changed. Falls back to wall-clock
 * time when git isn't available (e.g. some local shells).
 */
function getModifiedDate() {
  try {
    const iso = execSync("git show -s --format=%cI HEAD", {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (iso) return new Date(iso).toISOString();
  } catch {
    // git unavailable or not a checkout — fall back below.
  }
  return new Date().toISOString();
}

/**
 * The commit this build was made from, announced to Discord when a server
 * first starts on it (`lib/announceDeploy.ts`). Taken from the release id the
 * Docker build passes in, else Vercel's, else git; empty when none is a commit.
 *
 * Inlined at build time, so a build restored from the turbo cache carries the
 * commit it was first built from, as NEXT_PUBLIC_MODIFIED_DATE does. If that
 * commit was already announced, the new deploy is not.
 */
function getDeployedCommit() {
  const candidates = [
    process.env.SENTRY_RELEASE,
    process.env.VERCEL_GIT_COMMIT_SHA,
  ];
  try {
    candidates.push(
      execSync("git rev-parse HEAD", {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim(),
    );
  } catch {
    // git unavailable or not a checkout.
  }
  return candidates.find((sha) => /^[\da-f]{40}$/.test(sha ?? "")) ?? "";
}

/**
 * Shares the page cache and tag revalidations between several copies of the
 * server, through a Redis of the cache's own (`NEXT_CACHE_REDIS_URL`).
 *
 * Without it each copy keeps its own cache, so `/api/revalidate/*` reaches only
 * the copy that received the call and the others serve the old pages until
 * they expire, up to 30 days for SDE data.
 *
 * Off on Vercel, which shares its cache itself, and wherever the variable is
 * unset: a single self-hosted server keeps Next's own cache, on its disk. Set
 * the variable for the build as well as the server. The build never connects
 * to Redis, but it records when it ran, which is what lets the servers serve
 * the pages it prerendered instead of rendering each one again.
 */
const sharedCache = !process.env.VERCEL && !!process.env.NEXT_CACHE_REDIS_URL;
/** @param {"page" | "default" | "remote"} name */
const cacheHandlerPath = (name) =>
  fileURLToPath(new URL(`./cache/${name}.mjs`, import.meta.url));
/** @param {import("next").NextConfig} nextConfig */
const withSharedCache = (nextConfig) =>
  sharedCache
    ? withCache(nextConfig, {
        handlers: {
          page: cacheHandlerPath("page"),
          default: cacheHandlerPath("default"),
          remote: cacheHandlerPath("remote"),
        },
      })
    : nextConfig;

// `withBotId` injects the rewrites that proxy BotID's challenge script through
// our own origin, so ad-blockers and third-party script blockers can't defeat
// it. It wraps the Sentry-wrapped config (outermost) so its rewrites survive.
export default withBotId(
  withSentryConfig(withSharedCache(config), {
    // For all available options, see:
    // https://www.npmjs.com/package/@sentry/webpack-plugin#options

    org: "jitaspace",

    project: "jitaspace",

    // Only print logs for uploading source maps in CI
    silent: !process.env.CI,

    // For all available options, see:
    // https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/

    // Upload a larger set of source maps for prettier stack traces (increases build time)
    widenClientFileUpload: false,

    // Route browser requests to Sentry through a Next.js rewrite to circumvent ad-blockers.
    // This can increase your server load as well as your hosting bill.
    // `true` gives the route a random path on every build: a fixed one
    // (`/monitoring`) is recognised by content blockers, which then drop the
    // error reports of everyone who uses them.
    tunnelRoute: true,

    webpack: {
      // Enables automatic instrumentation of Vercel Cron Monitors. (Does not yet work with App Router route handlers.)
      // See the following for more information:
      // https://docs.sentry.io/product/crons/
      // https://vercel.com/docs/cron-jobs
      automaticVercelMonitors: true,

      // Tree-shaking options for reducing bundle size
      treeshake: {
        // Automatically tree-shake Sentry logger statements to reduce bundle size
        removeDebugLogging: true,
      },
    },
  }),
);
