import { z } from "zod";

/**
 * Specify your server-side environment variables schema here. This way you can ensure the app isn't
 * built with invalid env vars.
 */
const server = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]),

  /**
   * Populated by Next.js to identify the active server runtime ("nodejs" or
   * "edge"). Undefined outside the Next.js server runtime.
   */
  NEXT_RUNTIME: z.enum(["nodejs", "edge"]).optional(),

  NEXTAUTH_SECRET: z.string().min(1),

  DATABASE_URL: z.url(),
  /**
   * Most database connections one server instance may hold. Unset, it is 5,
   * which suits Vercel: many instances share a small PgBouncer. A self-hosted
   * deploy runs one long-lived instance, so 5 is its whole budget and a burst
   * of uncached pages starves it; set this to what its pooler can spare.
   * Read when the server starts, so it needs no rebuild. An empty value counts
   * as unset: an emptied field in a deploy dashboard must not stop the server.
   */
  DATABASE_POOL_MAX: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.coerce.number().int().min(1).max(100).optional(),
  ),
  REDIS_URL: z.string(),

  /**
   * Change-history database (the eve-builds CockroachDB, `history` schema),
   * read by @jitaspace/db-builds. Optional so the rest of the app builds
   * without it; the /history pages need it set to return data.
   */
  EVE_BUILDS_DATABASE_URL: z.url().optional(),
  EVE_BUILDS_DATABASE_SCHEMA: z.string().optional(),

  EVE_CLIENT_ID: z.string(),
  EVE_CLIENT_SECRET: z.string(),

  /**
   * Trigger.dev secret key (tr_prod_… / tr_dev_…) used by the status
   * dashboard's runs.list calls. Optional: the dashboard degrades to an
   * "unavailable" state when unset.
   */
  TRIGGER_SECRET_KEY: z.string().optional(),
  /** Overrides the Trigger.dev API base URL (defaults to https://api.trigger.dev). */
  TRIGGER_API_URL: z.url().optional(),
  CRON_SECRET: z.string().min(16),

  /**
   * The Discord bot (`@jitaspace/discord`), all optional. Without both
   * DISCORD_PUBLIC_KEY and DISCORD_BOT_TOKEN, `/api/discord/interactions`
   * answers 404; without DISCORD_BOT_TOKEN no notification is posted either. DISCORD_ADMIN_USER_IDS is a
   * comma-separated list of the Discord user ids allowed to run `/subscribe`, `/unsubscribe` and `/subscriptions`;
   * unset, nobody is.
   */
  DISCORD_PUBLIC_KEY: z.string().optional(),
  DISCORD_BOT_TOKEN: z.string().optional(),
  DISCORD_ADMIN_USER_IDS: z.string().optional(),
  /**
   * "1" makes a server post the `deploy` Discord notification when it first
   * starts on a new commit. Set it on the one deployment whose updates should
   * be announced, not on previews or a standby copy.
   */
  DISCORD_ANNOUNCE_DEPLOYS: z.string().optional(),
  /** The commit this build was made from; inlined by next.config.mjs. */
  DEPLOYED_COMMIT: z.string().optional(),
  /** Set by Next.js while `next build` runs ("phase-production-build"). */
  NEXT_PHASE: z.string().optional(),

  // Optional: a diagnostic toggle surfaced on /debug that nothing branches
  // on. Requiring it broke the README's one-click Vercel deploy, which
  // does not prompt for it, with an opaque "Invalid environment variables".
  SKIP_BUILD_STATIC_GENERATION: z.string().optional(),

  /**
   * Set to "1" by Vercel on its builds and functions; unset anywhere else
   * (`next dev`, a self-hosted `next start`). Gates the integrations that only
   * work on Vercel's platform.
   */
  VERCEL: z.string().optional(),

  /**
   * The CDN in front of a self-hosted deploy, which the app purges after a
   * deploy and when `/api/revalidate/*` runs (`lib/cdnPurge.ts`). Optional:
   * unset, nothing is purged, which is right on Vercel (its CDN is purged by
   * `revalidateTag` itself) and anywhere without a CDN. Cloudflare needs both
   * the zone and an API token with the Cache Purge permission.
   */
  CLOUDFLARE_ZONE_ID: z.string().min(1).optional(),
  CLOUDFLARE_API_TOKEN: z.string().min(1).optional(),
});

/**
 * Specify your client-side environment variables schema here. This way you can ensure the app isn't
 * built with invalid env vars. To expose them to the client, prefix them with `NEXT_PUBLIC_`.
 */
const client = z.object({
  /**
   * Next.js inlines `NODE_ENV` into the client bundle, so it must be part of
   * the client schema as well. Without it, `env.NODE_ENV` is `undefined` in
   * Client Components (the client proxy only carries vars from this schema),
   * which silently breaks `NODE_ENV`-gated UI and causes dev-only SSR/CSR
   * hydration mismatches.
   */
  NODE_ENV: z.enum(["development", "test", "production"]),

  NEXT_PUBLIC_GOOGLE_TAG_ID:
    process.env.NODE_ENV === "production"
      ? z.string().min(1)
      : z.string().min(1).optional(),

  NEXT_PUBLIC_DISCORD_INVITE_LINK: z.url(),
  NEXT_PUBLIC_MODIFIED_DATE: z.string().optional(),
  NEXT_PUBLIC_SITE_URL: z.url().optional(),

  // Optional: when unset, PostHog analytics is simply not initialized. This
  // keeps local dev and preview deploys working without a PostHog project.
  NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: z.string().min(1).optional(),
  NEXT_PUBLIC_POSTHOG_HOST: z.url().optional(),
});

/**
 * You can't destruct `process.env` as a regular object in the Next.js edge runtimes (e.g.
 * middlewares) or client-side, so we need to destruct manually.
 */
const processEnv = {
  NODE_ENV: process.env.NODE_ENV,
  NEXT_RUNTIME: process.env.NEXT_RUNTIME,
  NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET,
  DATABASE_URL: process.env.DATABASE_URL,
  DATABASE_POOL_MAX: process.env.DATABASE_POOL_MAX,
  REDIS_URL: process.env.REDIS_URL,
  EVE_BUILDS_DATABASE_URL: process.env.EVE_BUILDS_DATABASE_URL,
  EVE_BUILDS_DATABASE_SCHEMA: process.env.EVE_BUILDS_DATABASE_SCHEMA,
  EVE_CLIENT_ID: process.env.EVE_CLIENT_ID,
  EVE_CLIENT_SECRET: process.env.EVE_CLIENT_SECRET,
  TRIGGER_SECRET_KEY: process.env.TRIGGER_SECRET_KEY,
  TRIGGER_API_URL: process.env.TRIGGER_API_URL,
  CRON_SECRET: process.env.CRON_SECRET,
  DISCORD_PUBLIC_KEY: process.env.DISCORD_PUBLIC_KEY,
  DISCORD_BOT_TOKEN: process.env.DISCORD_BOT_TOKEN,
  DISCORD_ADMIN_USER_IDS: process.env.DISCORD_ADMIN_USER_IDS,
  DISCORD_ANNOUNCE_DEPLOYS: process.env.DISCORD_ANNOUNCE_DEPLOYS,
  DEPLOYED_COMMIT: process.env.DEPLOYED_COMMIT,
  NEXT_PHASE: process.env.NEXT_PHASE,
  SKIP_BUILD_STATIC_GENERATION: process.env.SKIP_BUILD_STATIC_GENERATION,
  VERCEL: process.env.VERCEL,
  CLOUDFLARE_ZONE_ID: process.env.CLOUDFLARE_ZONE_ID,
  CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
  NEXT_PUBLIC_GOOGLE_TAG_ID: process.env.NEXT_PUBLIC_GOOGLE_TAG_ID,
  NEXT_PUBLIC_DISCORD_INVITE_LINK: process.env.NEXT_PUBLIC_DISCORD_INVITE_LINK,
  NEXT_PUBLIC_MODIFIED_DATE: process.env.NEXT_PUBLIC_MODIFIED_DATE,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN:
    process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN,
  NEXT_PUBLIC_POSTHOG_HOST: process.env.NEXT_PUBLIC_POSTHOG_HOST,
};

// Don't touch the part below
// --------------------------

const merged = server.extend(client.shape);

// Unvalidated (SKIP_ENV_VALIDATION) runs read `processEnv`, not `process.env`.
// Next inlines only literal `process.env.X` expressions, so `NEXT_PUBLIC_*`
// values defined in next.config.mjs's `env` block (e.g. MODIFIED_DATE) are
// absent from the runtime `process.env` on the server but present in the
// browser — the two renders differed and the page failed to hydrate.
let env = processEnv as unknown as z.infer<typeof merged>;

if (!!process.env.SKIP_ENV_VALIDATION === false) {
  const isServer = typeof window === "undefined";

  const parsed = isServer
    ? merged.safeParse(processEnv) // on server we can validate all env vars
    : client.safeParse(processEnv); // on the client we can only validate the ones that are exposed

  if (parsed.success === false) {
    console.error(
      "❌ Invalid environment variables:",
      z.flattenError<Record<string, unknown>>(parsed.error).fieldErrors,
    );
    throw new Error("Invalid environment variables");
  }

  env = new Proxy(parsed.data, {
    get(target, prop) {
      if (typeof prop !== "string") return undefined;
      // Throw a descriptive error if a server-side env var is accessed on the client
      // Otherwise it would just be returning `undefined` and be annoying to debug
      if (
        !isServer &&
        !prop.startsWith("NEXT_PUBLIC_") &&
        !["NODE_ENV"].includes(prop)
      )
        throw new Error(
          process.env.NODE_ENV === "production"
            ? "❌ Attempted to access a server-side environment variable on the client"
            : `❌ Attempted to access server-side environment variable '${prop}' on the client`,
        );
      return target[prop as keyof typeof target];
    },
  }) as unknown as z.infer<typeof merged>;
}

export { env };
