import process from "node:process";

// eslint-disable-next-line no-restricted-properties
const url = process.env.NEXT_CACHE_REDIS_URL;

// A handler given no URL falls back to `REDIS_URL`, and would fill the
// application's Redis with page entries. `next.config.mjs` loads these files
// only when the variable is set, so this fails loudly if that ever changes.
if (!url) {
  throw new Error(
    "NEXT_CACHE_REDIS_URL is not set, but the shared cache handlers were loaded.",
  );
}

/**
 * Connection settings shared by the three cache handler files.
 *
 * `NEXT_CACHE_REDIS_URL` is a Redis of the cache's own, not `REDIS_URL`: the
 * cache needs a memory limit with eviction, and `REDIS_URL` holds application
 * data that must never be evicted.
 *
 * Read from `process.env`, not `~/env`: Next loads these files by path, outside
 * the application bundle, where that alias does not resolve.
 */
export const cacheOptions = { url };
