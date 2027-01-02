# @jitaspace/background-jobs-triggerdev

The **Trigger.dev** adapter for `@jitaspace/background-jobs` — the active runner
for the EVE-data background jobs. Every platform-agnostic job is wrapped as a
Trigger.dev task (or a scheduled task for the cron job) and exported from
`src/trigger/index.ts`.

## Layout

- `trigger.config.ts` — project ref (from `TRIGGER_PROJECT_REF`), `dirs`,
  `maxDuration`, and the Prisma build extension (modern mode).
- `src/adapter.ts` — `toTriggerTask(job)`: maps the `JobContext` primitives onto
  Trigger.dev (`run`→direct exec, `send`→`tasks.trigger`, `invoke`→
  `triggerAndWait().unwrap()`, `sleep`→`wait.for`, `singleton`/`concurrencyLimit`→
  `queue.concurrencyLimit`, `retries`→`retry.maxAttempts = retries + 1`,
  `NonRetriableError`→`AbortTaskRunError`).
- `src/trigger/index.ts` — loops `registry.jobs` and registers one Trigger task
  per job, so the set can't drift from the registry. Trigger v4 indexes by
  registration, not export, so nothing here is exported.

## Setup

1. Create a Trigger.dev project; set `TRIGGER_PROJECT_REF` (or edit the
   placeholder in `trigger.config.ts`).
2. Provide the worker's runtime env in the Trigger.dev project: `DATABASE_URL`,
   `REDIS_URL`, and optionally `DISCORD_BOT_TOKEN`: the jobs post their
   events (failed tasks, incursions, the killmail scraper, SDE schema drift)
   to the Discord channels routed with `/subscribe`. It is the only Discord
   variable the jobs read. Without it nothing is posted, and a run with a
   subscribed channel logs a warning saying so.
   `revalidate-sde-cache` also needs the web app's `CRON_SECRET` (the same
   value), and `NEXT_PUBLIC_SITE_URL` if the app is not at
   `https://www.jita.space`. Without them that job fails and SDE pages keep
   serving the previous build.
   `describe-type-lists` needs `ANTHROPIC_API_KEY`, a Claude API key with
   credit. It runs after each SDE ingest and pays only for the type lists that
   ingest added or changed. Without the key it fails when there are any, and
   those lists show no description.
   `discord-announce-new-builds` reads the web app's public `/api/history`,
   so it also uses `NEXT_PUBLIC_SITE_URL` when set; it needs no secret.

## Commands

```
pnpm dev      # trigger.dev dev (local) — needs TRIGGER_PROJECT_REF + a logged-in CLI
pnpm deploy   # trigger.dev deploy
pnpm type-check
```

## Deploying

Deployment runs through the official **Trigger.dev GitHub + Vercel integrations**
(connect the repo/project from the Trigger.dev dashboard) — there is no GitHub
Action or `TRIGGER_ACCESS_TOKEN` secret in this repo. For a manual/local deploy:
`pnpm deploy` (runs `trigger.dev deploy`).

Because this is a monorepo, set these in the Trigger.dev project's **build
settings** (Console → Project → Settings):

| Setting             | Value                                                   |
| ------------------- | ------------------------------------------------------- |
| Trigger config file | `packages/background-jobs-triggerdev/trigger.config.ts` |
| Install command     | `pnpm install`                                          |
| Pre-build command   | `pnpm db:generate`                                      |

The **pre-build command** is load-bearing: modern-mode `prismaExtension` does
**not** run `prisma generate`, and the native build server only runs
`pnpm install` + the bundle (never `turbo build`), so the Prisma client
(`packages/db/prisma/generated`) would be missing when esbuild bundles
`db/index.ts`. `pnpm db:generate` runs after install and before the build, and is
offline (no `DATABASE_URL` needed). The kubb-generated `*-client` packages already
self-generate via their own `postinstall`, so they're present after install.

### Deploying to a self-hosted instance

A self-hosted Trigger.dev has no GitHub integration and no build service, so
`.github/workflows/deploy-trigger-self-hosted.yml` does the same job: on every
push to `main` it builds the task image, pushes it to `ghcr.io` with the
workflow's own token, and registers the version with the instance. The instance
must be configured with `ghcr.io` as its registry and be able to pull the image
(a public package, or registry credentials on the supervisor).

The workflow is skipped until these exist in the repository's Actions settings:

| Kind     | Name                               | Value                                |
| -------- | ---------------------------------- | ------------------------------------ |
| Variable | `TRIGGER_SELF_HOSTED_API_URL`      | the instance's URL                   |
| Variable | `TRIGGER_SELF_HOSTED_PROJECT_REF`  | the project ref (`proj_…`)           |
| Secret   | `TRIGGER_SELF_HOSTED_ACCESS_TOKEN` | a deploy-only API key for Production |

## Status dashboard

The `/status` page in `apps/web` shows a Trigger.dev jobs dashboard backed by the
Management API (`runs.list`), authenticated with `TRIGGER_SECRET_KEY`.

## Error reporting (Sentry)

Task failures report to Sentry (same project as `apps/web`) via
`src/trigger/init.ts`: it calls `Sentry.init` and registers a global
`tasks.onFailure` hook. It **reuses the web app's Sentry env vars** —
`NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN` —
which are set in Vercel and synced to the Trigger env by the Vercel integration,
so there's nothing extra to configure. Reporting is gated to production
(`NODE_ENV === "production"`), so local `trigger.dev dev` runs stay quiet. When
`SENTRY_AUTH_TOKEN` is present, `sentryEsbuildPlugin` also uploads source maps at
deploy time for readable stack traces (skipped otherwise).
