# @jitaspace/eve-icons

## 0.3.0 — 2026-12-14

- Add `MiscNotificationsIcon`, the Neocom's notifications button (`res:/ui/texture/classes/notifications/widgeticon.png`). ([#1018](https://github.com/joaomlneto/jitaspace/pull/1018))

## 0.2.1 — 2026-12-13

- Build and type-check with TypeScript 6.0. No runtime or public-type changes. Each package's tsconfig now lists the ambient `types` (and the DOM `lib`, where used) it relies on, since TypeScript 6 no longer includes every installed `@types/*` package automatically. ([#1011](https://github.com/joaomlneto/jitaspace/pull/1011))

## 0.2.0 — 2026-10-10

- Rebuilt the package from the live EVE client: 875 UI icons in 20 sets (window icons, the client's modern glyph library, faction logos, killmarks, masteries, ship-tree glyphs, crimewatch, and more), each a generated `<Set><Name>Icon` component with its artwork inlined as data URIs, so the package no longer needs `next/image` or a bundler that understands image imports. Components take `size`, `width`/`height`, `fill`, and `color`, which tints single-colour glyphs. `EVE_ICONS` and `EVE_ICON_SETS` list every icon without loading artwork. The previous component names (`CalendarIcon`, `WalletIcon`, …) remain as aliases. ([#863](https://github.com/joaomlneto/jitaspace/pull/863))

  Breaking: `EveIconsContextProvider`, `useEveIconsConfig`, `ICON_VERSIONS` and the `variant` prop are gone; the old castor/incarna/rhea artwork was replaced by the current client's. The package is now publishable. The code stays MIT, but the artwork is © CCP hf. (Fenris Creations) and is not: see the package's LICENSE.

## 0.1.2 — 2026-08-09

- Declare the `next` dependency both packages already import. ([#705](https://github.com/joaomlneto/jitaspace/pull/705))

  `@jitaspace/ui` imports `next/*` in 15 files and `@jitaspace/eve-icons` in one, but neither listed `next` in its manifest. The imports resolved anyway because the workspace uses `nodeLinker: hoisted`, which flattens every dependency into the root `node_modules` — so an undeclared package is indistinguishable from a declared one until that setting changes or the package is consumed outside this repo.

  `@jitaspace/eve-components` already declares `next: 16.2.6`, and the version is pinned exactly to match it and `apps/web` so `manypkg` stays happy. Each package declares it in the same section it already uses for React — `dependencies` for `ui`, `devDependencies` for `eve-icons` — rather than changing either package's existing convention.

  The lockfile shrinks by ~120 lines: `next` now resolves once with a single peer key instead of several, so the duplicate `next@16.2.6(...)` resolution entries collapse. No functional change.

## 0.1.1 — 2026-08-09

- Declare the static-image module types once instead of once per package. ([#703](https://github.com/joaomlneto/jitaspace/pull/703))

  `@jitaspace/eve-icons` ships TypeScript source, so every consumer compiles its icon modules — and each of those does `import RheaImage from "./rhea.png"`. A standalone `.d.ts` inside eve-icons is never loaded by a consumer's program, so each consumer grew its own copy of the declarations: three hand-written files totalling 155 lines, with a comment asking that they be kept in sync by hand.

  They already weren't. `eve-icons` and `eve-components` held byte-identical copies while `@jitaspace/ui`'s had quietly lost its `*.svg` block, and between them they declared five extensions (`svg`, `jpg`, `jpeg`, `webp`, `avif`) that nothing in the monorepo imports.

  The reference now lives on `createIconComponent`, the module every icon imports, so the declarations travel with the import graph and reach any consumer without a per-package file. It points at `next/image-types/global` — the same types `apps/web` already references, and the same ones Next injects into a generated `next-env.d.ts` — so there is nothing left to keep in sync. `apps/web` keeps its own reference, which is independently justified: it makes the types available to `tsc` and ESLint before `next build` regenerates that file.

  Verified by removing the line: `@jitaspace/ui` goes from 0 to 185 `Cannot find module './*.png'` errors, confirming the single reference is what carries the declarations across the package boundary. No functional change.
