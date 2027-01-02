import { z } from "zod";

/**
 * Specify your server-side environment variables schema here. This way you can ensure the app isn't
 * built with invalid env vars.
 */
const server = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).optional(),
  DATABASE_URL: z.url(),
  REDIS_URL: z.string(),
  DISCORD_BOT_TOKEN: z.string().optional(),
  /**
   * `describe-type-lists` writes with it. Optional so every other job still
   * starts without it; that job fails, and says why, when it is unset and a
   * list needs a description.
   */
  ANTHROPIC_API_KEY: z.string().optional(),
  /**
   * The web app's `CRON_SECRET`: `revalidate-sde-cache` sends it to
   * `/api/revalidate/sde`. Optional so every other job still starts without
   * it; that job fails, and says why, when it is unset.
   */
  CRON_SECRET: z.string().optional(),
  /**
   * The web app's origin; production when unset, as in the web app. Checked by
   * `revalidate-sde-cache` rather than here: this schema is validated when
   * `db.ts` loads, so a malformed value would stop every job, not just that
   * one.
   */
  NEXT_PUBLIC_SITE_URL: z.string().optional(),
});

/**
 * Specify your client-side environment variables schema here. This way you can ensure the app isn't
 * built with invalid env vars. To expose them to the client, prefix them with `NEXT_PUBLIC_`.
 */
const client = z.object({});

/**
 * You can't destruct `process.env` as a regular object in the Next.js edge runtimes (e.g.
 * middlewares) or client-side, so we need to destruct manually.
 */
const processEnv = {
  NODE_ENV: process.env.NODE_ENV,
  DATABASE_URL: process.env.DATABASE_URL,
  REDIS_URL: process.env.REDIS_URL,
  DISCORD_BOT_TOKEN: process.env.DISCORD_BOT_TOKEN,
  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
  CRON_SECRET: process.env.CRON_SECRET,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
};

// Don't touch the part below
// --------------------------

const merged = server.extend(client.shape);

let env = process.env as unknown as z.infer<typeof merged>;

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
