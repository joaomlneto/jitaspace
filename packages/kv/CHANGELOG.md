# @jitaspace/kv

## 0.3.0 — 2026-10-05

- Removed the `allianceIds` queue. Its only producer and consumer (the EVE Kill alliance backfill) were removed in favour of the hourly `esi-update-alliances` job. ([#815](https://github.com/joaomlneto/jitaspace/pull/815))

## 0.2.0 — 2026-06-09

- refactor(db,kv,chat): replace self-initialising singletons with factories ([#540](https://github.com/joaomlneto/jitaspace/pull/540))

  `@jitaspace/db`, `@jitaspace/kv`, and `@jitaspace/chat` previously read
  environment variables at module load. They now export factory functions
  instead of singletons:
  - `@jitaspace/db` — `createPrismaClient({ connectionString, logQueries? })`
  - `@jitaspace/kv` — `createKv({ redisUrl })` (async, returns `{ redis, kv }`)
  - `@jitaspace/chat` — `createChat({ discordBotToken?, discordUpdatesChannelId? })`

  Apps build the instance from their own validated env in a thin local shim.
  `background-jobs` and `web` have been updated accordingly.

## 0.1.1 — 2026-05-25

- Updated dependencies [d197156]
