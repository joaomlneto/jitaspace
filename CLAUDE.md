# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

JitaSpace is a Turborepo + pnpm monorepo for an EVE Online companion web app (mail, assets, market orders, wallet, killmails, rich-text rendering of EVE's HTML, and scheduled background data sync). The main product is `apps/web`, a Next.js 16 app, live at [jita.space](https://www.jita.space).

> Two sibling docs cover the same ground for other tools: `AGENTS.md` (concise agent guide with per-area file map) and `.github/copilot-instructions.md` (detailed build/CI guide). Keep this file consistent with them when making changes.

## Package Manager

Use **pnpm exclusively** — the root `preinstall` hook runs `only-allow pnpm`, so `npm install`/`yarn` fail. Pinned to `pnpm@11.3.0`; Node `>=24.15.0` (see `.nvmrc`).

## Key Commands

Scripts are in the root `package.json`. One does more than its name suggests: `pnpm clean:workspaces` (`turbo clean`) runs each workspace's own clean script, and 27 of those delete the workspace's `node_modules` as well as its build output — so it uninstalls dependencies too. Re-run `pnpm install` afterwards.

### Running a single test

Jest suites live in `apps/web` and most `packages/*` (`hooks`, `ui`, `eve-components`, `eve-icons`, `background-jobs`, `auth`, `auth-utils`, `utils`, `tiptap-eve`, `eve-resources`, …). `apps/web` runs Jest behind `pnpm with-env` (loads root `.env`); packages run Jest directly. From the workspace that owns the test:

```bash
pnpm test path/to/file.test.ts          # a single file
pnpm test -- -t "test name substring"   # by test name
pnpm test:watch                          # interactive watch
```

Packages that touch the validated env need `SKIP_ENV_VALIDATION=1` (several set it in their own `jest.config.ts`).

## Critical: code generation before build

Two generated artifacts are prerequisites and the Turbo `build`/`type-check` tasks depend on them. After a fresh clone, a schema change, or a `openapi.json`/`kubb.config.ts` change, run them explicitly:

```bash
pnpm db:generate     # Prisma client → packages/db
pnpm kubb:generate   # OpenAPI → TypeScript clients in packages/*-client/src/generated/
```

If you see import errors for `@jitaspace/db` or `@jitaspace/esi-client`, these haven't run yet.

**If a stale ESLint cache is failing you.** `pnpm lint` uses `--cache`, which keys on each linted file's contents rather than on the generated types it imports, so errors cached before codegen (typically `no-unsafe-*` on `prisma.*`) can replay after you regenerate and the fix looks like it did nothing. The turbo `lint` task now declares the same `db:generate`/`kubb:generate` edges as `build` and `type-check`, so `pnpm lint` can no longer run ahead of the generators — but a cache written by an older checkout, or by invoking `eslint` directly in a package, still can. Recover with `pnpm clean:eslint-cache` (use the script — the `rm` inside it aborts under zsh on unmatched globs).

**Never edit generated files directly.** Instead edit the source and regenerate:

- Prisma client → edit `packages/db/prisma/schema.prisma`, then `pnpm db:generate`
- API clients → edit the package's `openapi.json` / `kubb.config.ts`, then `pnpm kubb:generate`

## Applying schema changes to the database

**Deploying does not apply the schema.** The web app's build commands (`apps/web/vercel.json`, `apps/web/Dockerfile`) run `db:generate` (Prisma client codegen — required to compile) but **not** `db:push`. Applying a schema change to production is a separate, deliberate step you take by hand:

```bash
pnpm db:diff        # read-only — review the pending change first
pnpm db:push        # apply it
```

**Both commands hit whatever `DATABASE_URL` points at.** Check the datasource line each one prints before you let a push proceed. If the database sits behind a connection pooler, point them at the database itself, not the pooler. `db:diff` is `prisma migrate diff --from-config-datasource --to-schema` — read-only, never writes; add `pnpm --filter @jitaspace/db db:diff:sql` for SQL rather than the summary. There is no `prisma/migrations` directory (`packages/db/prisma.config.ts` declares a path for one, but it has never existed), so `db push` is the only mechanism — and Prisma's own docs recommend against it in production. Treat every push as a manual, reviewed operation.

**To run them against another database, set `DATABASE_URL` for that command only.** `dotenv -e` never overrides a variable already in the environment, so the root `.env` stays as it is:

```bash
DATABASE_URL='postgresql://<role>:<password>@<host>:<port>/<database>' pnpm db:diff
```

**Push as the role that owns the tables.** Other roles can read and write rows but not change the schema, so a push from one of them stops at `ERROR: must be owner of table …`.

**Why the deploy no longer pushes.** It used to, and it broke 18 production deploys between 2026-08-05 and 2026-08-09. `db push` reconciles the database to _whatever `schema.prisma` sits on the commit being deployed_, so a PR branched **before** a schema-adding PR proposes **dropping** the newer tables. PR #691 — a type-check fix that never touched the schema — proposed dropping 33 populated tables (38,823 rows). Prisma refused and the build went red; the red build was the safety net. The failure mode to recognise if you ever see it again:

- **`Use the --accept-data-loss flag …`** — `schema.prisma` on this commit is _behind_ the database. Rebase onto the commit that added the missing models. **Never add that flag to a build or run it unattended** — it drops the listed tables with no migration history to recover from. Dropping something on purpose is the one legitimate use, and it belongs in a deliberate expand/contract sequence: add the new shape and push, ship code that stops using the old one, then remove it from the schema and push again in a reviewed window. Never drop a column the currently-deployed code still selects.

**Renaming a column: rename it by hand, then push.** `db push` cannot express a rename: it proposes dropping the column, adding an empty `NOT NULL` one and rebuilding the primary key if the column is in it, and it stops at the data-loss prompt. Run `ALTER TABLE "X" RENAME COLUMN "old" TO "new";` in the reviewed window instead. It keeps every row, the primary key follows the column, and `db:diff` then reports no difference. Code still selecting the old name fails from that moment until its deploy lands, so check which deployed web and Trigger.dev code reads the table first.

**Adding a foreign key: fill it first, and do not use `db push`.** PostgreSQL refuses a key while any row points at one that does not exist, and `db push` then stops halfway, keeping the keys it already added; it also blocks writes to the table while it checks. Follow "Adding keys to a database that has rows" in `packages/background-jobs/README.md`, which also has the rollback.

**`Removed foreign key` in `db:diff` means your branch is behind.** `db push` drops keys the schema on your branch lacks **without asking**, because no data is lost. Merge `main` first.

**Push before you merge — the consequence of forgetting used to be quiet, and is now loud.** `cacheComponents` resolves every argument-free `"use cache"` read during the build prerender, so a schema change that lands on `main` unapplied hits those reads with a database error. What happens next depends on where the `catch` sits relative to the cache boundary:

- **`catch` inside the same function as `"use cache"` → silent.** The catch runs normally, `notFound()` wins, and the route is **prerendered as a 404 with a green build**. Nine routes had this shape (`regions`, `categories`, `agents`, `skills`, `ship-scanner`, `dogma/attributes`, `dogma/effects`, `lp-store`, `lp-store/all`). **All nine were fixed on 2026-08-30**, so no route in `apps/web` has it today — the shape is described here only so you can recognise and reject it. See **Never catch a database error inside a `"use cache"` scope** below.
- **`catch` outside the cache scope → loud.** Where `"use cache"` sits in a `data.ts` helper and the page catches around the call, the throw is not contained and the export dies. Only `active-wars` and `travel` are this shape; verified by building against an unreachable database, which exits on `app/active-wars/data.ts:153` despite the guard at `page.tsx:16-20`.
- **Tables no route reads → no signal at all.** The incident's own `NpcCorporation*` tables are written only by `packages/background-jobs`; that drift class gives a green build, a green site, and a Trigger.dev job failing where nobody is looking.

Reads behind `connection()` (e.g. `app/history/page.tsx:24`) or behind `await params` inside a `<Suspense>` boundary are request-time and unaffected either way.

## Database

The main database is PostgreSQL, reached through `DATABASE_URL`. Where it is hosted is not this repository's business, and nothing here should assume a provider, a port or a pooler. The build-history database (`EVE_BUILDS_DATABASE_URL`, `@jitaspace/db-builds`) is a separate one.

- **Leave `sslrootcert=system` out of the URL.** `pg-connection-string` treats `system` as a file path and every query fails.
- **Write code that works behind a transaction-mode pooler.** The deployed apps may connect through one (PgBouncer, for example), so do not rely on session state: no session-level `SET`, advisory locks, `LISTEN`/`NOTIFY` or temporary tables across statements. Nothing uses them today.
- **Connections are finite.** Each `createPrismaClient` instance holds its own pool, and its size is configurable. The total across every copy of the web app and every running job has to fit what the database, or the pooler in front of it, allows.
- **Bulk writes: one statement, not many concurrent ones.** PostgreSQL takes a `FOR KEY SHARE` lock on the referenced row, so concurrent single-row updates on mutually-referencing rows (stargate pairs) deadlock with `40P01`. Write such links in a single `UPDATE … FROM (VALUES …)`, as `ingestSdeStargates` does.

## Never catch a database error inside a `"use cache"` scope

In `apps/web`, a `catch` that swallows a database failure inside a cached scope turns a blip into a cached 404 that is served for up to 30 days, and nothing reports it. **Let the read throw.** The full rule, its sanctioned exceptions, and how to diagnose an instance are in `apps/web/CLAUDE.md`.

## Environment variables & `SKIP_ENV_VALIDATION`

Copy `.env.example` to `.env` at the repo root. `apps/web/env.ts` validates env vars with Zod (server schema, plus `NEXT_PUBLIC_`-prefixed client schema) and `next.config.mjs` imports it unless `SKIP_ENV_VALIDATION` is set.

**For CI, lint, builds, or any environment without real secrets, set `SKIP_ENV_VALIDATION=1`** or the build/dev server aborts with env errors. Required vars for a real run include `DATABASE_URL`, `REDIS_URL`, `NEXTAUTH_SECRET`, `EVE_CLIENT_ID`, `EVE_CLIENT_SECRET` (full list in `.env.example` / `turbo.json` `globalEnv`).

## Repository Structure

Workspaces are `apps/*`, `packages/*` and `tooling/*`; each `package.json` describes its package. What the layout does not tell you:

- `packages/ui` is presentational and dependency-light: no hooks, no data fetching. Data-aware components go in `packages/eve-components`. Neither knows the web app's routes: anything that links to a page (entity anchors such as `TypeAnchor`, breadcrumbs, the data-fetching entity cards) lives in `apps/web/components` and links through `HoverPrefetchLink` (`apps/web/components/Link`), which prefetches on hover, touch or focus rather than on sight.
- `apps/storybook` showcases `packages/ui` and renders it in the web app's real themes: it imports `apps/web/themes`, `app/mantine-provider.tsx` and the cards' `WebEntityLinksProvider` through the `~/` alias, so a change there shows up in (and can break) its `type-check` and `build`. Stories use real EVE ids from `stories/fixtures.ts`.
- Entity cards come in two halves: a props-only `*CardDisplay` in `packages/ui/Card` (built on the shared `EntityCard` frame, `full` or `compact`) and a data-fetching `*Card` in `apps/web/components/Card` that fills it from ESI and resolves every referenced name in one `useEntityRefs` lookup. The displays link entities only through an `EntityLinksProvider`: the web app mounts `WebEntityLinksProvider` (`apps/web/components/Link/EntityLinks.tsx`, with the routes from `apps/web/lib/entityPath.ts`) in the root layout, and without a provider the cards render plain names. Add a new card the same way, and give it stories in `apps/storybook/stories/Cards`.
- `tooling/eslint`, `tooling/prettier` and `tooling/tsconfig` are shared presets: extend them, don't redefine them.
- There is no `apps/worker`. Background jobs run on Trigger.dev: the logic lives in `@jitaspace/background-jobs`, and the `@jitaspace/background-jobs-triggerdev` adapter runs it.
- `packages/eve-icons` **commits CCP artwork** (`assets/*.png`, copied from the live client) and is publishable. Its LICENSE splits the terms: the code is MIT, the art is © CCP hf. / Fenris Creations and is not. Refresh the art with `pnpm --filter @jitaspace/eve-icons icons:sync` and review the diff: an icon CCP renames or removes is a breaking change for importers. The components in `src/generated/` are built from the PNGs by its `kubb:generate` script, which only reuses that task name. `apps/eve-icons-gallery` is a static site for browsing them (its `vercel.json` skips builds the commit does not affect).
- `apps/icon-server` is a separate Nitro service, deployed on its own and not part of the web app. It resolves icon/type IDs through `@jitaspace/db` and fetches the images from CCP's CDN via `@jitaspace/eve-resources`. `@jitaspace/ui`'s `EveIconAvatar` points at it.
- The Discord bot is `@jitaspace/discord`. Discord delivers its slash commands as signed POSTs to `apps/web/app/api/discord/interactions` (no Gateway connection, so no separate process), and its notifications are posted from where each event happens: the web app's startup hook (`deploy`), the Trigger.dev failure hook (`job-failed`) and jobs. Which channel gets which event is the `DiscordNotificationRoute` table, edited with `/subscribe` and `/unsubscribe`. Its README covers setup and adding an event.

## Tech Stack

Versions are in the manifests. Two notes they do not carry:

- **Kubb:** keep `@kubb/*` at `>=4.38.0` — 4.37.x had codegen bugs (object-array collapse, `#`-prefixed keys).
- **Testing:** Jest 30 (unit). Cypress 15 runs a small smoke suite (`apps/web/cypress/e2e/smoke.cy.ts`) whose assertions are request-level: the homepage does not 5xx, `/about` server-renders, the PWA manifest is served, and an unknown route 404s. It gates "this deploy came up and serves real routes", not feature behaviour — there is still no meaningful E2E coverage.

## Key Conventions

- **Internal imports:** `@jitaspace/<name>` with `workspace:*` version specifiers in `package.json`.
- **Adding a new `@jitaspace/*` package to the web app:** if it ships TypeScript source, add it to `transpilePackages` in `apps/web/next.config.mjs`; server-only/Node-only deps go in `serverExternalPackages` instead (e.g. `bull`).
- **New dependencies** go in the consuming package's `package.json`, not root.
- **ESLint:** flat config only (`eslint.config.ts`); never `.eslintrc.*`. `apps/web` lints with `--flag unstable_native_nodejs_ts_config`.
- **TypeScript:** `moduleResolution: Bundler`, `strict`, `noUncheckedIndexedAccess`; all packages extend `tooling/tsconfig/base.json`.
- **Prettier import order** (via `@ianvs/prettier-plugin-sort-imports`): React/Next → third-party → `@jitaspace/*` types → `@jitaspace/*` values → relative.
- **Build note:** `apps/web` sets `typescript.ignoreBuildErrors: true` in CI, so TS errors don't fail the Next build — but they still fail `pnpm type-check`. Always run `pnpm type-check` to validate types.

Conventions specific to the web app (nuqs, ISR, SDE caching, data tables, page metadata, ship tree, `@jitaspace/db-builds`) live in `apps/web/CLAUDE.md`, which loads when you work under `apps/web`.

## Changesets

```markdown
---
"@jitaspace/package-name": patch | minor | major
---

Description of the change.
```

patch = bug fix/internal; minor = new feature/export; major = breaking.

**When a changeset is required:**

- **Publishable packages — always.** Only seven workspaces are publishable (`auth-utils`, `db`, `esi-metadata`, `eve-icons`, `eve-resources`, `solar-system-map`, `tiptap-eve`); every other workspace is `"private": true`. A change to one of these needs a changeset with a developer-facing description.
- **`@jitaspace/web` — always for user-visible changes.** `web` is private and never published, but its changesets are the release-notes queue — the large majority of pending changesets are `web` — so they **must be end-user-readable** ("Fixed mail search not returning results"), not implementation detail. If a change elsewhere produces a visible web-app effect, add `"@jitaspace/web": patch` with a user-facing note.
- **Other private packages — optional.** Internal-only fixes routinely ship without one (e.g. PRs #651 and #652 in `background-jobs`). Add one when the change is worth recording for other developers. The changeset-bot's "No Changeset found" warning on such a PR is expected and can be ignored.

**Versioning: `pnpm version-packages`, by hand, on an up-to-date `main`.** It runs `.changeset/version-packages.ts`, not `changeset version`. Every commit on `main` goes live when it lands, so each commit that added changesets is replayed as a release of its own, dated the day it landed (UTC), however long the changesets waited. `@jitaspace/web` is versioned by date, `YYYY-MM-DD-NN` (NN counts that day's web releases), so its bump type is ignored; every other package gets a semver bump per release, and none is bumped only because a dependency was. Each entry links its pull request. The changesets are then deleted, and the changelogs (`apps/web/CHANGELOG.md` is the `/changelog` page) and versions are committed like any other change. Nothing runs it in CI, and `changeset publish` (`pnpm publish-packages`) is likewise manual.

## CI

Four GitHub Actions run on pushes to `main` and on pull requests (all set `SKIP_ENV_VALIDATION=1`):

- **`type-check.yml`:** `pnpm install --frozen-lockfile` → `pnpm type-check`. A hard gate — the repo is expected to be **green**, so a type error fails the PR. No explicit codegen step: the turbo `type-check` task depends on the Prisma and Kubb generators, so a clean checkout produces them itself.
- **`lint.yml`:** `pnpm install --frozen-lockfile` → `pnpm peers check` → `pnpm lint` → `pnpm format:check`. `pnpm lint` also runs `manypkg check`, which fails on a dependency declared at different versions across workspaces. `pnpm peers check` is the only peer-dependency gate. `strictPeerDependencies` is `true`, but a frozen install never resolves, and `pnpm add`/`pnpm update` write a lockfile with unmet peers after only a warning. Every `@mantine/*` package peers on `@mantine/core`/`@mantine/hooks` at exactly its own version, so keep all `@mantine/*` specifiers on one caret floor and bump them together — updating one alone is what this step catches.
- **`cypress.yml`:** spins up PostgreSQL 18 + Redis (plus CockroachDB, only for the build-history database) → push DB schema, and create an empty build-history database from `@jitaspace/db-builds`' schema (`/history` is prerendered from it) → `pnpm build` → start web → run the smoke suite. It gates that the build succeeds, the server boots, and four real routes respond. Recording and `--parallel` are enabled only when `CYPRESS_RECORD_KEY` is present, so fork PRs run the suite unrecorded instead of failing. The job also supplies placeholder `NEXT_PUBLIC_*` values: `SKIP_ENV_VALIDATION` is never inlined into the client bundle, so `env.ts` always validates in the browser and a build without them produces a bundle that throws on load.
- **`sonarcloud.yml`:** `pnpm install --frozen-lockfile` → `pnpm test` (coverage) → SonarQube scan. New code must keep coverage above the quality gate.

`.githooks/pre-commit` also runs `pnpm lint` locally. It is bypassable with `--no-verify`, and it is only installed once the root `prepare` script has run — so a failed `pnpm install` leaves a checkout with no local lint gate. `lint.yml` is the backstop.

Local equivalent before pushing: `pnpm db:generate` → `SKIP_ENV_VALIDATION=1 pnpm build` → `pnpm peers check` → `pnpm lint` → `pnpm format:check` → `pnpm type-check` → `pnpm test`.

> After merging `main`, re-run `pnpm db:generate` before trusting a type-check: a schema change plus a stale client makes valid columns look missing and cascades into unrelated errors. If a fresh worktree reports errors inside a `dist/` or `prisma/generated/` path, that is a stale `tsbuildinfo` or an unbuilt package, not repo state — clear `node_modules/.cache` and rebuild.
