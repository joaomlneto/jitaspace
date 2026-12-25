# GitHub Copilot Agent Instructions — JitaSpace

## What This Repo Is

Turborepo monorepo for an EVE Online companion web application. Two apps (`apps/web`, `apps/cli`) and 20+ shared packages under `packages/`. The main product is `apps/web`, a Next.js 16 app. Background jobs run on Trigger.dev (the `background-jobs-triggerdev` adapter); there is no `apps/worker`.

**Tech stack:** Node.js >=24.15.0 · TypeScript 6.0 · Next.js 16 · React 19 · Mantine 9 · TanStack Query 5 · Prisma 7 + PostgreSQL · EVE Online SSO (OAuth2 + PKCE) · Trigger.dev · Turborepo 2 · pnpm 11.3.0

---

## Package Manager — pnpm Only

**Always use pnpm.** A `preinstall` hook rejects npm and yarn. Never run `npm install` or `yarn`.

```bash
pnpm install                  # Install all workspace dependencies
pnpm install --frozen-lockfile  # CI-safe install (do not alter lockfile)
```

---

## Environment Setup

Copy `.env.example` to `.env` at the repo root before running locally. Required variables: `DATABASE_URL`, `REDIS_URL`, `NEXTAUTH_SECRET`, `EVE_CLIENT_ID`, `EVE_CLIENT_SECRET`.

**For CI, lint, or builds without secrets, always set `SKIP_ENV_VALIDATION=1`** — this bypasses the Zod env validation in `apps/web/next.config.mjs` that would otherwise abort without real credentials.

---

## Pre-Build Requirements (MUST run before `pnpm build`)

Two code-generation steps are prerequisites for the build:

```bash
pnpm db:generate      # Generates Prisma client from packages/db/prisma/schema.prisma
pnpm kubb:generate    # Generates API clients from OpenAPI specs in packages/*-client/
```

Turbo's `build` task declares these as dependencies, but always run them explicitly after a fresh clone or after changing the DB schema or any `swagger.json` / `kubb.config.ts`.

**Never edit generated files directly:**

- `packages/db/` (Prisma client) — edit `packages/db/prisma/schema.prisma`, then run `pnpm db:generate`
- `packages/esi-client/src/generated/**` and other `packages/*-client/src/generated/**` — edit the `swagger.json` or `kubb.config.ts`, then run `pnpm kubb:generate`

**Applying the schema to the database is a separate, manual step.** `pnpm db:generate` only writes the Prisma client; it does not touch the database. The web app's build commands (`apps/web/vercel.json`, `apps/web/Dockerfile`) run `db:generate` and **not** `db:push` — `db push` reconciles the database down to the schema on the deployed commit, so running it from a build makes any PR branched before a schema-adding PR propose dropping the newer tables. That broke 18 production deploys in 2026-08. To apply a schema change:

```bash
pnpm db:diff          # read-only — review the pending change
pnpm db:push          # apply it, then merge
```

Never pass `--accept-data-loss`. Both commands act on whatever `DATABASE_URL` points at: point it at the database itself, not a connection pooler in front of it, and run them as the role that owns the tables — any other role fails with `must be owner of table`. See CLAUDE.md → "Applying schema changes to the database" and "Database".

---

## Build

```bash
SKIP_ENV_VALIDATION=1 pnpm build   # Build all packages and apps via Turbo
```

`build` outputs to `.next/**` (web) and `dist/**` (packages). The web app sets `typescript.ignoreBuildErrors: true` in CI (`apps/web/next.config.mjs`) so TypeScript errors do not fail the Next.js _build_ — the dedicated `type-check.yml` workflow catches them instead, and it is a hard gate: the repo is expected to be green.

---

## Validation Commands (run these to confirm changes are correct)

```bash
pnpm lint                          # ESLint (flat config) + manypkg workspace checks
pnpm lint:fix                      # Auto-fix linting issues
pnpm format:check                  # Prettier in check mode — what lint.yml runs
pnpm format                        # Prettier (also sorts imports)
pnpm type-check                    # tsc --noEmit across all workspaces
pnpm test                          # Jest unit tests across workspaces (generates coverage)
```

**Run in order for a full local CI check:**

1. `pnpm db:generate`
2. `SKIP_ENV_VALIDATION=1 pnpm build`
3. `pnpm lint`
4. `pnpm type-check`
5. `pnpm test`

---

## Continuous Integration

Four GitHub Actions workflows run on pushes to `main` and on pull requests:

**Lint** (`.github/workflows/lint.yml`):

- Sequence: `pnpm install --frozen-lockfile` → `pnpm peers check` → `pnpm lint` → `pnpm format:check`
- `pnpm peers check` is the only peer-dependency gate: `strictPeerDependencies` is `true` in `pnpm-workspace.yaml`, but a frozen install never resolves, and `pnpm add`/`pnpm update` write a lockfile with unmet peers after only a warning. Keep every `@mantine/*` specifier on one caret floor and bump them together — each Mantine package peers on `@mantine/core`/`@mantine/hooks` at exactly its own version.
- `pnpm lint` also runs `manypkg check`, which fails on a dependency declared at different versions across workspaces
- Uses `SKIP_ENV_VALIDATION=1`

**Type Check** (`.github/workflows/type-check.yml`):

- Sequence: `pnpm install --frozen-lockfile` → `pnpm type-check`
- A hard gate — a type error fails the PR. No explicit codegen step: the turbo `type-check` task depends on the Prisma and Kubb generators, so a clean checkout produces them itself.
- Uses `SKIP_ENV_VALIDATION=1`

**Cypress Tests** (`.github/workflows/cypress.yml`):

- Requires PostgreSQL 18 and Redis services, plus a CockroachDB container used only for the build-history database
- Sequence: `pnpm install` → push DB schema (`cd packages/db && pnpm exec prisma db push`) → create an empty build-history database from `@jitaspace/db-builds`' `schema.prisma` → `pnpm build` → start web server → run Cypress (parallel, 2 containers)
- NOT feature coverage: `apps/web/cypress/e2e/smoke.cy.ts` is a four-assertion smoke suite whose checks are request-level — the homepage does not 5xx, `/about` server-renders, the PWA manifest is served, and an unknown route 404s. The job gates that the build succeeds, the server boots and real routes respond.
- Uses `SKIP_ENV_VALIDATION=1`, plus placeholder `NEXT_PUBLIC_*` values. `SKIP_ENV_VALIDATION` is not a `NEXT_PUBLIC_` variable, so Next never inlines it into the client bundle and `env.ts` always runs the client schema in the browser — without those placeholders the build produces a bundle that throws on load.

**SonarCloud** (`.github/workflows/sonarcloud.yml`):

- Runs on `main` pushes and all PRs
- Sequence: `pnpm install --frozen-lockfile` → `pnpm test` (produces coverage) → SonarQube scan
- Uses `SKIP_ENV_VALIDATION=1` and a dummy `DATABASE_URL` for the codegen that runs in postinstall hooks

---

## Key File Locations

| Purpose                    | Path                                                                     |
| -------------------------- | ------------------------------------------------------------------------ |
| Root scripts & pnpm config | `package.json`, `pnpm-workspace.yaml` (there is no `.npmrc`)             |
| Turbo pipeline config      | `turbo.json`                                                             |
| Web app entry & routes     | `apps/web/app/`                                                          |
| Web app config             | `apps/web/next.config.mjs`, `apps/web/env.ts`                            |
| DB schema                  | `packages/db/prisma/schema.prisma`                                       |
| ESI API client generation  | `packages/esi-client/kubb.config.ts`, `packages/esi-client/swagger.json` |
| Auth config                | `packages/auth/index.ts` (SSO flow in `packages/auth/src/oauth/`)        |
| Discord bot                | `packages/discord/`, `apps/web/app/api/discord/interactions/route.ts`    |
| Shared ESLint rules        | `tooling/eslint/base.ts`                                                 |
| Shared Prettier config     | `tooling/prettier/index.mjs`                                             |
| Shared TypeScript config   | `tooling/tsconfig/base.json`                                             |
| Jest config (web)          | `apps/web/jest.config.ts`                                                |
| Cypress config (web)       | `apps/web/cypress.config.ts`                                             |

---

## Adding New Local Packages to the Web App

When a new `@jitaspace/*` package exports TypeScript source and needs to be imported by `apps/web`:

1. Add the package to the `transpilePackages` array in `apps/web/next.config.mjs`
2. If the package has server-only dependencies (e.g. Node.js-only modules), add those to `serverExternalPackages` instead

---

## Conventions

- **Internal imports:** Always use `@jitaspace/<package-name>` with `workspace:*` as the version specifier in `package.json`
- **ESLint:** Flat config format (`eslint.config.ts`). Do not use `.eslintrc.*` format.
- **TypeScript:** `moduleResolution: Bundler`, `strict: true`, `noUncheckedIndexedAccess: true`. All packages extend `tooling/tsconfig/base.json`.
- **Prettier + import sorting:** Import order enforced via `@ianvs/prettier-plugin-sort-imports`: React/Next first, then third-party, then `@jitaspace/*` types, then `@jitaspace/*` values, then relative imports.
- **Environment validation:** `apps/web/env.ts` uses Zod. All new server env vars go in the server schema, client vars (prefixed `NEXT_PUBLIC_`) go in the client schema.
- **SDE cache policy:** a `"use cache"` scope that reads only SDE-ingested tables calls `cacheSdeRead()` (`apps/web/lib/sdeCache.ts`), which tags it `sde` with `cacheLife("max")`; `ingest-sde-all` purges the tag through the `revalidate-sde-cache` job and `/api/revalidate/sde` (authenticated with `CRON_SECRET`). Never use it for data the ingest does not write (LP offers, wars, prices, history) — that data would go stale for up to a month. A scope that reads both keeps its own `cacheLife` and adds only `cacheTag(SDE_CACHE_TAG)` (e.g. `app/lp-store/page.tsx`). Details in `CLAUDE.md`.

---

## Common Pitfalls

- **Missing generated files:** If you see import errors for `@jitaspace/db` or `@jitaspace/esi-client`, run `pnpm db:generate` and/or `pnpm kubb:generate` first.
- **Env validation crash:** Build or dev server crashes with env errors → set `SKIP_ENV_VALIDATION=1`.
- **Wrong package manager:** Any `npm install` or `yarn` command will fail with a preinstall error — use pnpm only.
- **Prisma client generation:** `packages/db` has **no** `postinstall` hook — the Prisma client is produced by the turbo `db:generate` edges that `build`, `lint` and `type-check` declare. The generated-client packages (`esi-client`, `evekill-client`, `evetycoon-client`, `fuzzworks-market-client`, `zkillboard-client`, `sde-client`, `hooks`) do run codegen on `postinstall`. CI sets a dummy `DATABASE_URL` so those succeed without a real database. After `pnpm install --ignore-scripts`, run `pnpm db:generate` and `pnpm kubb:generate` explicitly.
- **`apps/web` lint command:** Uses `--flag unstable_native_nodejs_ts_config` for native ESM TypeScript config support.

---

Prefer these instructions over re-deriving the basics, but verify before relying on any specific claim: version numbers, CI gates and "currently broken" statements drift as the repo changes, and this file is not always updated in the same PR. `CLAUDE.md` is the most actively maintained of the three agent docs — if they disagree, believe it, and fix this one.
