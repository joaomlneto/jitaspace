# @jitaspace/eve-components

## 2.0.6 — 2026-09-29

- Item images in lists load faster and with fewer requests: each item's icon is shown straight away instead of first asking the image server which images the item has. Ships now show their inventory icon rather than switching to their 3D render a moment later. ([#787](https://github.com/joaomlneto/jitaspace/pull/787))

## 2.0.5 — 2026-09-27

- Fixed structure names showing as "Unknown" — including in the title of a structure's own page — for characters allowed to see them. Removing a character from the account menu no longer switches your active character when the one you removed wasn't the active one. ([#769](https://github.com/joaomlneto/jitaspace/pull/769))

## 2.0.4 — 2026-08-23

- Read numeric and CSS-length avatar sizes as pixels in `getAvatarSize`. ([#735](https://github.com/joaomlneto/jitaspace/pull/735))

  Mantine's `size` prop accepts a named size (`"md"`), a raw pixel number (`64`) or a CSS length (`"1rem"`). `getAvatarSize` only handled the first: it looked `size` up as a key in the named-size map, and anything absent fell through to the `1024` default. Every numeric and `rem` size in the app therefore resolved to 1024 — 39 numeric call sites and 5 `"1rem"` ones.

  That number is not cosmetic. `EveImageServerAvatar` feeds it to `esiImageSizeClamp` to choose the resolution it requests from the EVE image server, so `<CharacterAvatar size={20} />` asked for a 1024x1024 portrait. `EveEntityAvatar` and `EveMailSenderAvatar` feed it to the `width`/`height` of their fallback SVG icons, so the same prop drew a 1024px icon where a 24px one was wanted.

  `getAvatarSize` now returns a number size directly, parses `px`/`rem`/`em`/unitless length strings, and keeps the `1024` fallback only for values it genuinely cannot read. Non-positive sizes fall back to the default rather than producing `NaN` downstream.

  Two existing tests asserted the old behaviour and were rewritten: a numeric size no longer resolves through a string-coerced key lookup (`{ 32: 500 }` with `size={32}` now yields `32`, not `500`), since Mantine's numeric size means pixels.

- Stop the `TypeAvatar` variation lookup retrying a permanent failure forever. ([#735](https://github.com/joaomlneto/jitaspace/pull/735))

  Moving the lookup into this package added a `response.ok` check so a non-2xx is no longer parsed as if it were a variation list. That check is right, but it changed the failure semantics: the previous fetcher never threw, so SWR cached the (nonsense) result and issued exactly one request. Throwing hands control to SWR's error-retry path, and SWR retries errors indefinitely by default — `errorRetryCount` is absent from its defaults, and `useSWRImmutable` only disables stale/focus/reconnect revalidation, not error retry. Every mounted avatar holding an unknown type id would have scheduled an endless background retry chain.

  The lookup now passes `shouldRetryOnError: false`, since a non-2xx from the variations endpoint is a permanent answer about that type id. Rendered output is unchanged either way.

  The fetcher had no test coverage — `swr/immutable` is mocked wholesale in this package's suite, so it was never executed. It now has tests for both the success and non-2xx paths, plus tests pinning the retry config and the pinned-variation short-circuit.

- Move `TypeAvatar`'s image-variation lookup out of `@jitaspace/ui`. ([#735](https://github.com/joaomlneto/jitaspace/pull/735))

  `@jitaspace/ui` is documented as dependency-light and free of data fetching, but `TypeAvatar` ran an `swr` request against `images.evetech.net/types/<id>` to discover which variations a type offers — and `swr` was never declared as a dependency of the package.

  The component is now split along the same display-twin seam as `EveEntityNameDisplay` / `EveEntityName`. `TypeAvatar` in `@jitaspace/ui` renders a variation it is given (defaulting to `"icon"`) and performs no lookup; a new `TypeAvatar` in `@jitaspace/eve-components` owns the `swr` request and delegates to it, and pins a `variation` to skip the request entirely. The fetcher now also checks `response.ok` before parsing, instead of calling `.json()` on an error response.

  `apps/web` call sites and `EveEntityAvatar` import `TypeAvatar` from `@jitaspace/eve-components`; the six type-backed wrappers in `@jitaspace/ui` (`StarAvatar`, `StargateAvatar`, `StructureAvatar`, `StationAvatar`, `SolarSystemStarAvatar`, `PlanetAvatar`) all pin a variation and stay on the presentational component. Rendered output is unchanged.

  One call site was passing Mantine's `variant="render"` instead of `variation="render"`. Mantine types `variant` as a bare `string`, so the typo type-checked and silently fell through to the lookup; `ItemTypeLinkControl` now asks for the render it intended.

## 2.0.3 — 2026-08-22

- Added `RaceAnchor` and `BloodlineAnchor`. Races and bloodlines are SDE reference data rather than ESI-resolvable entities, so they cannot route through `EveEntityAnchor`; both build the href from the id directly, with no name lookup. ([#725](https://github.com/joaomlneto/jitaspace/pull/725))

  `CorporationAnchor` now accepts an optional `corporationId`, matching `TypeAnchor`, `CharacterAnchor` and `FactionAnchor`. All three new/changed components render their children unlinked while the id is nullish, so a call site can no longer emit `/corporation/undefined` for `next/link` to prefetch. `CorporationAnchor` also drops the trailing slash from its href so it reads like every sibling anchor; that part is cosmetic, since `next/link` already normalised the slash away before the request was made.

  `EveEntityAnchor` now prefers the `category` prop over the category reported by `useEsiName`. That value is read off the resolved cache entry, so it stayed undefined until the name lookup landed and every typed anchor rendered `href="#"` in the meantime — even though the destination follows from the id alone.

## 2.0.2 — 2026-08-09

- Declare the static-image module types once instead of once per package. ([#703](https://github.com/joaomlneto/jitaspace/pull/703))

  `@jitaspace/eve-icons` ships TypeScript source, so every consumer compiles its icon modules — and each of those does `import RheaImage from "./rhea.png"`. A standalone `.d.ts` inside eve-icons is never loaded by a consumer's program, so each consumer grew its own copy of the declarations: three hand-written files totalling 155 lines, with a comment asking that they be kept in sync by hand.

  They already weren't. `eve-icons` and `eve-components` held byte-identical copies while `@jitaspace/ui`'s had quietly lost its `*.svg` block, and between them they declared five extensions (`svg`, `jpg`, `jpeg`, `webp`, `avif`) that nothing in the monorepo imports.

  The reference now lives on `createIconComponent`, the module every icon imports, so the declarations travel with the import graph and reach any consumer without a per-package file. It points at `next/image-types/global` — the same types `apps/web` already references, and the same ones Next injects into a generated `next-env.d.ts` — so there is nothing left to keep in sync. `apps/web` keeps its own reference, which is independently justified: it makes the types available to `tsc` and ESLint before `next build` regenerates that file.

  Verified by removing the line: `@jitaspace/ui` goes from 0 to 185 `Cannot find module './*.png'` errors, confirming the single reference is what carries the declarations across the package boundary. No functional change.

## 2.0.1 — 2026-08-09

- Stop the anchor prop types from rejecting Mantine's `style` prop. ([#700](https://github.com/joaomlneto/jitaspace/pull/700))

  All 25 anchor components declare their props as `AnchorProps & Omit<LinkProps, "href"> & Omit<React.HTMLProps<HTMLAnchorElement>, "ref" | "size">`. The two halves disagree about `style`: Mantine's is `MantineStyleProp` (which also allows an array of styles, or a function of the theme), while the DOM half is plain `CSSProperties`. Any caller that typed its own props from `AnchorProps` and spread them through therefore failed with TS2322.

  The DOM half's `style` is now omitted so the Mantine type wins, which is what these components actually forward to. `CSSProperties` remains assignable, so no existing call site changes.

- Fix three defects that the package's ~1,000 configuration-induced type errors had been masking. ([#700](https://github.com/joaomlneto/jitaspace/pull/700))

  `SolarSystemSovereigntyAvatar` passed the solar system's `star_id` to `StarAvatar`'s `starId` prop, but that component takes a **type** id — the unknown prop was swallowed by the props spread, so the no-sovereignty fallback silently rendered an empty placeholder instead of the star. It now resolves the star through `useStar` and passes `typeId`, matching how the star avatars are wired everywhere else.

  `MailingList` was declared three times over (in the sender anchor, avatar and name modules), making the name ambiguous across the barrel re-exports in `index.ts` (TS2308). It now lives once in `types.ts` and is re-exported from the package root as before.

  `CalendarEventOwnerAnchor`'s `ownerType` was typed `string` and forwarded to `EveEntityAnchor`, which accepts only a `ResolvableEntityCategory`. It is now `ResolvableEntityCategory | "eve_server"`, so the `eve_server` branch narrows the rest correctly.

## 2.0.0 — 2026-08-02

- Serve market group icons from the database, and address icon images by id. ([#678](https://github.com/joaomlneto/jitaspace/pull/678))
  - **`@jitaspace/db`** — `MarketGroup` gains an optional `iconId` foreign key to `Icon` (plus an index). ESI's market group endpoint has no icon, so the column is owned by the SDE ingest.
  - **`@jitaspace/background-jobs`** — `ingestSdeMarketGroups` populates `iconId` from `marketGroups.yaml`, dropping ids missing from `icons.yaml` the same way `ingestSdeTypes` does. `scrapeEsiMarketGroups` now excludes `iconId` from its local-vs-remote diff so it doesn't rewrite every row on each run.
  - **`@jitaspace/ui`** — `EveIconAvatar` now lives here. It builds its URL from the icon id (`icons.jita.space/icons/{iconId}`, served by `@jitaspace/icon-server`) instead of looking the icon file up in the SDE, so it issues no requests. `eveIconUrl` is exported alongside it, and `EveIconAvatarPlaceholder` uses icon id 0 — the server's own unknown-icon image.
  - **`@jitaspace/eve-components`** — **breaking**: `EveIconAvatar` moved to `@jitaspace/ui`; it no longer fetches, so it no longer belongs in the data-aware package. Import it from `@jitaspace/ui`. `MarketGroupAvatar` is unchanged for callers.

  Requires a schema push and a re-run of `ingest-sde-market-groups`; until that job runs the new column is null and market group icons fall back to the placeholder.
