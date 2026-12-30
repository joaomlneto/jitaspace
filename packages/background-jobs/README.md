# @jitaspace/background-jobs

Platform-agnostic EVE Online background-job logic. Each job is defined once here
against an abstract execution context and run by a platform **adapter**:

- **Trigger.dev** — `@jitaspace/background-jobs-triggerdev` (the active runner).

This package imports **no** platform SDK (no `@trigger.dev/*`); the abstract
context keeps the jobs portable to another adapter if one is ever added.

## Defining a job

```ts
import { defineJob } from "../core";

export const scrapeEsiWars = defineJob<{ batchSize?: number }>({
  id: "scrape-esi-wars", // stable: also the Trigger.dev task id
  name: "Scrape Wars",
  trigger: { type: "event" }, // or { type: "cron", cron: "TZ=UTC 30 * * * *" }
  concurrencyLimit: 1, // singleton: true for one-at-a-time
  retries: 5,
  handler: async (ctx) => {
    ctx.payload.batchSize; // input (the job payload)
    await ctx.run("step name", async () => {
      /* a durable step on the adapter */
    });
    await ctx.send("other-job-id", { ... }); // fire-and-forget
    await ctx.invoke("other-job-id", { ... }); // trigger + await result
    await ctx.sleep("rate limit", "60s");
    return { stats: { ... } };
  },
});
```

All jobs are collected in `jobs/index.ts` (`jobs` array + `registry`). The
adapters build their platform functions/tasks from that single list, and
`ctx.send`/`ctx.invoke` resolve targets by id through the registry.

## Notes

- `kv` (Redis/Bull queues) and `discord` (notifications) are **lazy** (`getKv`,
  `getRedis`, `notifyDiscord`) so importing a job doesn't open a connection —
  important for the Trigger.dev build, which imports every task module to index it.
- `ctx.run` is a plain call on Trigger.dev (the whole task body re-runs on
  retry). All jobs here are idempotent.
- The Redis queue processors drain via `drainQueue` (a bounded, returns-cleanly
  loop) instead of Bull's never-returning `.process()`.

## Foreign keys

The database enforces them, so a row can only be written once the rows it points
at exist. The jobs see to that themselves, in any order:

- `ingestSdeTable` and `ingestSdeCompositeTable` go through `writeWithReferences`
  (`helpers/references.ts`). It looks up the ids a table points at and creates
  the missing rows, by running the ingest that fills them or by asking ESI for
  the characters, corporations and alliances. Nullable references are set in a
  second write, so two tables can point at each other.
- Jobs that record live state (sovereignty, incursions) use `ensureReferences`,
  which creates single rows.
- An id that exists nowhere is logged. A nullable reference is stored as null; a
  row that requires it is left out.
- While an ingest still has references to set in a second write, the SDE counts
  as not fully ingested. If the run dies there, `watch-sde` runs
  `ingest-sde-all` again, which completes the rows.

`schema.prisma` is the only place the keys are declared. `pnpm db:generate`
writes them to `@jitaspace/db/prisma/references`, which the helpers read. A job
that brings in a whole table names it in `fills`; that is how a missing row finds
the job to run.

Leave an id a plain column, with a comment saying why, when EVE itself uses ids
that neither ESI nor the SDE describes (`Mission.killDungeonId`).

### Adding keys to a database that has rows

`psql` commands below take the database from `DATABASE_URL`.

1. Deploy the code that declares the keys. It works without them.
2. Run `ingest-sde-all`, then `backfill-missing-references`, one at a time. Run
   the backfill again until it returns no `created` and no `unresolved`.
3. Ids that stay `unresolved` exist nowhere. Set the column to null, or, if it is
   required, delete the row and whatever points at it. `isDeleted` does not help:
   the key still checks the row. A required type never gets this far: the
   backfill creates a placeholder for it, with `isDeleted` set.
4. Add the keys as `NOT VALID`. They then apply to new writes at once, without
   reading the rows already there. A statement that cannot get its lock fails
   instead of holding up the site; repeat this step to add the ones left.

   ```bash
   pnpm --filter @jitaspace/db db:diff:sql -o add-keys.sql
   ```

   Read `packages/db/add-keys.sql`. It must hold nothing but `ADD CONSTRAINT`.

   ```bash
   sed '/ADD CONSTRAINT/s/;$/ NOT VALID;/' packages/db/add-keys.sql | PGOPTIONS='-c lock_timeout=5s' psql "$DATABASE_URL" -v ON_ERROR_STOP=1
   ```

5. Check the existing rows, one key at a time. This does not block writes. If one
   fails, go back to step 2: the backfill looks again at every key not validated.

   ```bash
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
   SELECT format('ALTER TABLE %s VALIDATE CONSTRAINT %I', conrelid::regclass, conname)
   FROM pg_constraint WHERE contype = 'f' AND NOT convalidated \gexec
   SQL
   ```

6. Check that this returns nothing, since Prisma does not report a key that was
   never validated, and that `pnpm db:diff` finds no difference.

   ```bash
   psql "$DATABASE_URL" -c "SELECT conname FROM pg_constraint WHERE contype = 'f' AND NOT convalidated"
   ```

**To undo it, drop the keys before reverting the code**, since the older code does
not create the rows they need. `<commit>` is the one before the keys:

```bash
git show <commit>:packages/db/prisma/schema.prisma > packages/db/before.prisma
```

```bash
pnpm --filter @jitaspace/db db:diff:sql --to-schema before.prisma -o drop-keys.sql
```

Read `drop-keys.sql`: it must hold nothing but `DROP CONSTRAINT`. Then run it with
`psql "$DATABASE_URL" -f`.

## Scripts

```
pnpm type-check   # tsc --noEmit
pnpm test         # jest (registry + util tests)
pnpm lint
```

`scripts/` holds one-off runs that are not jobs. `bootstrapIndustryCostIndices.ts`
fills the industry cost index history from EVE Ref's archive before the hourly
`esi-sync-industry-cost-indices` job first runs (the history is append-only, so
nothing can be added before what the job has written). It resumes where the
database ends, and caches its downloads in `~/.cache/jitaspace/everef-industry-systems` for re-runs:

```
pnpm with-env tsx scripts/bootstrapIndustryCostIndices.ts --dry-run   # count only
pnpm with-env tsx scripts/bootstrapIndustryCostIndices.ts --cluster
```

It needs `xz` on the PATH (EVE Ref's yearly archives are `.tar.xz`). The full
history (from 2017-11-29) is ~41M rows; on Postgres 18 it loaded in 3.5 hours,
mostly waiting on EVE Ref's rate limit for the current year's hourly files.
`--cluster` rewrites the table in system order afterwards (it locks the table,
so pause the hourly job first); without it, a busy system's "All" chart reads
one table page per row.
