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
- Jobs that record live state (sovereignty, incursions, insurance prices) use
  `ensureReferences`, which creates single rows.
- An id that exists nowhere is logged. A nullable reference is stored as null; a
  row that requires it is left out.

`schema.prisma` is the only place the keys are declared. `pnpm db:generate`
writes them to `@jitaspace/db/prisma/references`, which the helpers read. A job
that brings in a whole table names it in `fills`; that is how a missing row finds
the job to run.

To add a key when rows are already stored, run `backfill-missing-references`
before `pnpm db:push`: it creates the rows they point at, and returns the ids
that exist nowhere, which would stop the push.

## Scripts

```
pnpm type-check   # tsc --noEmit
pnpm test         # jest (registry + util tests)
pnpm lint
```
