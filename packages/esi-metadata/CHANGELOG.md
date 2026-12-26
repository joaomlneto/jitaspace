# @jitaspace/esi-metadata

## 0.7.2 — 2026-12-26

- The EVE-KILL client is now generated from EVE-KILL's own OpenAPI spec. It had been generated from an old copy of ESI's, so it called ESI's routes on eve-kill.com. Every client's spec file is renamed from `swagger.json` to `openapi.json`, and all of them are now OpenAPI 3.1. The other clients' generated code is unchanged. ([#1038](https://github.com/joaomlneto/jitaspace/pull/1038))

## 0.7.1 — 2026-12-13

- Build and type-check with TypeScript 6.0. No runtime or public-type changes. Each package's tsconfig now lists the ambient `types` (and the DOM `lib`, where used) it relies on, since TypeScript 6 no longer includes every installed `@types/*` package automatically. ([#1011](https://github.com/joaomlneto/jitaspace/pull/1011))

## 0.7.0 — 2026-10-07

- Add `isNpcCharacterId(id)`, `isNpcCorporationId(id)` and the `npcCorporationIdRanges` they need, so callers stop hand-writing those ID ranges. ([#847](https://github.com/joaomlneto/jitaspace/pull/847))

## 0.6.0 — 2026-10-07

- Add `isStationId(id)`, which tells whether an ID falls in the station ID range (`stationRanges`), so callers stop rebuilding the check from `isIdInRanges`. ([#846](https://github.com/joaomlneto/jitaspace/pull/846))

## 0.5.1 — 2026-09-27

- Added curated descriptions for the nine ESI scopes that had none, so
  `getScopeDescription` no longer falls back to echoing the raw scope string for
  them: access lists, character activities (mercenary tactical operations),
  character and corporation freelance jobs, corporation projects, character and
  corporation structures (mercenary dens, skyhooks, sovereignty hubs), and the
  two new-convention scopes `esi.activity.char:read` (military campaigns) and
  `esi.cosmetic.char:read` (SKINR licenses and Paragon Hub listings). ([#767](https://github.com/joaomlneto/jitaspace/pull/767))

  Descriptions are derived from the endpoints each scope actually gates, and note
  the in-corporation role a scope additionally requires where the spec declares
  one (`Project_Manager` for corporation freelance jobs and project contributors,
  `Station_Manager` for corporation structures).

## 0.5.0 — 2026-08-30

- Regenerated the ESI scope and endpoint metadata against compatibility date
  2026-08-18. Adds the `esi.activity.char:read` and `esi.cosmetic.char:read`
  scopes together with the endpoints behind them (SKINR cosmetics, Paragon Hub
  and Military Campaigns). ([#747](https://github.com/joaomlneto/jitaspace/pull/747))

  These two scopes are the first to use ESI's new `esi.{domain}.{subject}:{action}`
  naming convention, which runs alongside the legacy `esi-{domain}.{action}.v{N}`
  form rather than replacing it. Consumers that pattern-match scope strings need
  to accept both. The `generate-scopes` description parser was only matching the
  legacy prefix, so a curated description written for a new-style scope was
  invisible to it and the "no curated description" warning would never clear.

## 0.4.4 — 2026-08-22

- build: declare a conditional `exports` map for the publishable packages ([#721](https://github.com/joaomlneto/jitaspace/pull/721))

  `auth-utils`, `esi-metadata` and `tiptap-eve` published only `main`/`module`/`types`.
  Node ignores `module` entirely, so with the package marked `"type": "module"` both
  of the following were wrong for anyone installing from npm:
  - **ESM consumers loaded the CJS build.** `import.meta.resolve` landed on
    `dist/index.cjs`, so the ESM output shipped in every tarball but was never used,
    and the namespace object carried a spurious `default` key.
  - **CJS TypeScript consumers could not compile.** Under `module: node16`,
    `types` resolved to `dist/index.d.ts`, which is ESM, giving
    `TS1479: ... cannot be imported with 'require'`. Runtime was fine, so this was
    purely a type-resolution failure — and invisible in-repo, where `nodenext` and
    `bundler` both pass.

  All three now declare the same `import`/`require` map `@jitaspace/db` already used,
  pointing `require` at the `dist/index.d.cts` that `tsup --dts` was already emitting
  but nothing referenced. Every package also exposes `./package.json`, which some
  tooling reads.

  The map lives under `publishConfig`, not at the top level: `exports` outranks
  `main`, so a top-level map pointing into `dist/` would override
  `main: "./index.ts"` and break in-repo consumption via `transpilePackages`, which
  expects TypeScript source that `dist/` does not contain in a fresh clone.

## 0.4.3 — 2026-08-20

- build: run the publishable packages' build on `prepack`, not `prepublishOnly` ([#720](https://github.com/joaomlneto/jitaspace/pull/720))

  `prepublishOnly` does not run for `pack`, and `dist/` is gitignored — so in a
  fresh clone `pnpm pack` silently produced a tarball containing only
  `package.json`, `README.md` and `LICENSE`, with no code, while its manifest
  still advertised `main: ./dist/index.cjs`. Nothing warned at any step.

  `prepack` runs for `pnpm pack`, `npm pack` and `pnpm publish` alike, so packing
  and publishing now both build first. (Keeping both hooks would build twice on
  publish, so this replaces rather than adds.)

## 0.4.2 — 2026-08-07

- Align the tsconfig `exclude` list with the rest of the monorepo so `tsc --noEmit` can never pick up generated output. Each package now excludes `node_modules`, `build`, `dist` and `coverage`; previously `build` was missing everywhere and `coverage` was missing from `@jitaspace/db`. ([#694](https://github.com/joaomlneto/jitaspace/pull/694))

  No behaviour change today — these packages already excluded `dist`, so nothing was being mis-checked. This is preventative: `exclude` _replaces_ rather than extends the list inherited from `@jitaspace/tsconfig/base.json` (relative paths in an extended config resolve against the directory of the config that declared them, so the base's entries point at `tooling/tsconfig/` for every consumer). A package that omits an entry therefore silently type-checks that directory the first time something writes to it, which is what happened to `@jitaspace/tiptap-eve`.

## 0.4.1 — 2026-08-06

- The `type-check` script no longer passes `--jsx react-jsx` on the command line. Neither package contains JSX or resolves any `.tsx` source, so the flag was a no-op; where the setting is genuinely needed it now lives in the package's `tsconfig.json`, which keeps editors and `tsc` in agreement. No change to emitted output. ([#691](https://github.com/joaomlneto/jitaspace/pull/691))

## 0.4.0 — 2026-07-18

- chore(esi-client): bump the ESI compatibility date from `2025-12-16` to `2026-07-17` ([#666](https://github.com/joaomlneto/jitaspace/pull/666))

  Regenerates `endpointScopes` from the newly downloaded spec. The scope list itself is unchanged (ESI advertises every scope regardless of compatibility date), but the endpoint map picks up the routes added between the two dates:
  - **Sovereignty rework (`2026-05-19`)**: `/sovereignty/map` and `/sovereignty/structures` are gone, unified into `/sovereignty/systems`.
  - **New routes**: character access-lists, mercenary tactical operations and mercenary dens, corporation skyhooks and sovereignty hubs, `/skyhooks/raidable`, and `/meta/name`.

  Consumer-visible changes in `@jitaspace/esi-client` (private, so not versioned here):
  - `GetCharactersCharacterId` was renamed to `GetCharactersDetail` upstream, renaming every generated symbol for `GET /characters/{character_id}` (`getCharactersDetail`, `useGetCharactersDetail`, `GetCharactersDetailQueryResponse`, …).
  - `CharactersDetail.title` was renamed to `corporation_title`, and gained the required `achievement_score` plus an optional `character_title_id`.

  The compatibility date is now stored in one place: `download-schema` pins it in the request URL, and `buildscript.js` reads it back out of the downloaded spec's `info.version` instead of keeping a second hardcoded copy that could drift.

## 0.3.0 — 2026-06-21

- feat(esi-metadata): publish as a public npm package, generated from the ESI spec ([#583](https://github.com/joaomlneto/jitaspace/pull/583))
  - Publishable: tsup build (CJS + ESM + types), removes the private flag, adds publishConfig/files/repository metadata, bundles the MIT LICENSE, and fixes the README to document the actual exports.
  - `scopes` and `endpointScopes` are now generated from the EVE Online ESI OpenAPI spec (the same pinned spec that drives the client) via `kubb:generate`, instead of being hand-maintained. This picks up 7 scopes that were missing and drops 1 that CCP removed.
  - `ESIScope` is now a forgiving union (`KnownESIScope | (string & {})`): known scopes still autocomplete, but scopes CCP adds later no longer break consumers (notably the `scp` claim decoded from a live token). The closed set is exported as `KnownESIScope`.
  - Scope descriptions stay hand-curated in `descriptions.ts` (the spec only echoes the scope name); the generator warns about any scope lacking a description rather than failing.
