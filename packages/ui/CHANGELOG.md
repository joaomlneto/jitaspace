# @jitaspace/ui

## 1.2.2 — 2026-08-23

- Fix the remaining bug-tier findings from the `@jitaspace/ui` review. ([#742](https://github.com/joaomlneto/jitaspace/pull/742))

  **`SkillBar`'s `missingStrong` squares were invisible.** The style key was spelled `backGroundColor`, so React dropped it — and because those levels _are_ required they never reached the `notRequired` border branch either, leaving 8×8 boxes with no fill and no outline. The existing suite had full line coverage of this component and still missed it, because it never passed that `requirementType`.

  **Avatars with no id showed a real, unrelated entity.** `EveImageServerAvatar` substituted entity id `1`, so an id-less `<CharacterAvatar />` rendered whatever portrait the image server has for character 1. The three call sites that do this use the avatar as a decorative glyph beside a menu item, where Mantine's own placeholder is what they want. It also interpolated the missing id into the alt text, so screen readers were read "characters undefined portrait". Both fixed; `alt` is now destructured so a caller's value can't be overwritten by the props spread, and no alt is emitted when there is no image to describe. (Mantine renders that text as `title` on its placeholder `<span>` rather than as an `alt`, which is what the tests now assert against.)

  **`MailLabelColorSwatch` had no fallback colour.** `color ?? "primary"` is neither a CSS colour keyword nor a Mantine theme key, so the declaration was discarded and the swatch rendered blank. It now falls back to `var(--mantine-primary-color-filled)`. The test covering this asserted `toHaveStyle({ backgroundColor: "primary" })`, which passed against the broken component — jsdom discards the invalid declaration and jest-dom parses the expected value the same way, so it compared empty to empty. Rewritten to assert on the style attribute.

  **Three icon-only ActionIcons had no accessible name.** `OpenInformationWindowActionIcon`, `OpenMarketWindowActionIcon` and `SetAutopilotDestinationActionIcon` rendered a button whose only child was an SVG, so assistive technology had nothing to announce. They now share a `TooltipActionIcon` that carries an `aria-label` matching the tooltip. It also stops using the native `disabled` attribute, which removes the button from the tab order and stops it receiving mouse events (the browser retargets those to an ancestor), so the tooltip explaining the button never opened in the state that most needs it — and these buttons go unavailable whenever no handler is passed. Unavailability is now `aria-disabled` plus Mantine's `data-disabled` (which applies the disabled styling without the native attribute), with the click handler dropped, so the button stays focusable and a screen reader announces its name, its dimmed state and the tooltip together. The tooltip also opts into focus and touch events (Mantine defaults to hover only). Their props now extend `ActionIconProps`, so `size`, `color` and `variant` reach the button — note that `apps/web`'s own wrappers around these still declare narrow prop types of their own, so app call sites do not get that reach until those are widened as well.

  **`StandingsBadge` used unreadable text on two tiers.** The orange and red tiers forced black text over `#b53209` and `#800007`, measuring 3.4:1 and 1.9:1 against WCAG AA's 4.5:1 for normal text. Every tier now pins both its background and its text colour and forces `variant="filled"`, giving 16.1:1, 7.3:1, 5.3:1, 6.1:1 and 10.9:1. Leaving the text to the variant is not an option here: both app themes set `Badge.extend({ defaultProps: { variant: "outline" } })`, under which the label takes the theme accent over these forced backgrounds — amber on dark red. Pinned by tests that compute the WCAG contrast ratio, and that render under an outline-defaulting theme as well as a bare one.

## 1.2.1 — 2026-08-23

- Follow-ups from an independent review of the avatar-size fix. ([#735](https://github.com/joaomlneto/jitaspace/pull/735))

  **HiDPI.** Requesting an image at the avatar's CSS pixel size left six avatars between 48px and 128px upscaled on 2x displays, where the old 1024 fallback had made them crisp by accident. `EveImageServerAvatar` now emits a `srcSet` with `1x` and `2x` candidates, so the browser picks by its own `devicePixelRatio` and still fetches exactly one image. Reading `devicePixelRatio` in JS instead would either mismatch on hydration or download the 1x image before upgrading it. The candidate is dropped when both collapse to the same URL at the clamp's floor or ceiling.

  **Non-positive lengths.** `getAvatarSize({ size: 0 })` fell back to the default size but `getAvatarSize({ size: "0" })` returned 1024 — the exact over-fetch the original fix set out to remove. `parseCssLength` now reports a readable-but-non-positive length as its own value so both paths reach the default; only genuinely unreadable values (`"auto"`, `"100%"`) keep the 1024 fallback.

  **Unit case.** CSS units are case-insensitive; the pattern was not, so `"16PX"` resolved to 1024. It now matches case-insensitively. `em` remains approximated as `rem`, which is documented at the helper — it is relative to the element's own font size, which is not knowable there, and the approximation beats the unreadable fallback.

- Read numeric and CSS-length avatar sizes as pixels in `getAvatarSize`. ([#735](https://github.com/joaomlneto/jitaspace/pull/735))

  Mantine's `size` prop accepts a named size (`"md"`), a raw pixel number (`64`) or a CSS length (`"1rem"`). `getAvatarSize` only handled the first: it looked `size` up as a key in the named-size map, and anything absent fell through to the `1024` default. Every numeric and `rem` size in the app therefore resolved to 1024 — 39 numeric call sites and 5 `"1rem"` ones.

  That number is not cosmetic. `EveImageServerAvatar` feeds it to `esiImageSizeClamp` to choose the resolution it requests from the EVE image server, so `<CharacterAvatar size={20} />` asked for a 1024x1024 portrait. `EveEntityAvatar` and `EveMailSenderAvatar` feed it to the `width`/`height` of their fallback SVG icons, so the same prop drew a 1024px icon where a 24px one was wanted.

  `getAvatarSize` now returns a number size directly, parses `px`/`rem`/`em`/unitless length strings, and keeps the `1024` fallback only for values it genuinely cannot read. Non-positive sizes fall back to the default rather than producing `NaN` downstream.

  Two existing tests asserted the old behaviour and were rewritten: a numeric size no longer resolves through a string-coerced key lookup (`{ 32: 500 }` with `size={32}` now yields `32`, not `500`), since Mantine's numeric size means pixels.

- Stop a caller-supplied `style` from silently dropping `LoginWithEveOnlineButton`'s hover state. ([#735](https://github.com/joaomlneto/jitaspace/pull/735))

  `{...otherProps}` was spread after the computed `style` object, so `<LoginWithEveOnlineButton style={{ width: "100%" }} />` replaced the whole object — losing the layout, the colour-scheme text colour and the hover background that had just been fixed. The same silent-drop failure mode the hover fix existed to remove. Mantine merges an array `style` in order, so the computed object and the caller's are now both applied, caller last.

  The button also carries `mantine-focus-auto` now. `UnstyledButton` ships no focus ring of its own, so keyboard users had no affordance at all where pointer users got the hover highlight.

- Make `MailLabelColorSelect` safe to server-render. ([#735](https://github.com/joaomlneto/jitaspace/pull/735))

  The random starting colour was picked in the `useState` initialiser, so the server and the client chose different ones and hydration mismatched on every uncontrolled mount. It now starts from a deterministic swatch and seeds the random one on mount.

  Scope worth being precise about: the app's only consumer, `ManageMailLabelsModal`, spreads `form.getInputProps("color")` over a form whose `initialValues.color` is already randomised, so the component is always controlled there and the seeding path never runs. This fixes a latent defect in the component rather than a symptom users were seeing, which is why it carries no `@jitaspace/web` note.

- Declare the `@tiptap/pm` peer where Tiptap is actually used. ([#735](https://github.com/joaomlneto/jitaspace/pull/735))

  `@tiptap/pm` is a hard peer dependency of both `@tiptap/core` and `@tiptap/react`, pinned to an exact version. `@jitaspace/ui` was the only workspace declaring it — and it never imported a line of Tiptap, so pruning its unused dependencies left the peer satisfied by nobody. Under `nodeLinker: hoisted` with `strictPeerDependencies: false` that still resolves, silently, from the transitive copy; it would break the day the chain supplying it changes. It is now declared by `@jitaspace/tiptap-eve` and `@jitaspace/web`, which are the workspaces that build on Tiptap.

  Also cleaned up two leftovers in `@jitaspace/ui`: `postcss`, `postcss-preset-mantine` and `postcss-simple-vars` were unused devDependencies (the package has no postcss config and no stylesheet of any kind), and `jest.config.ts` still carved a `transformIgnorePatterns` exception for `@tiptap`, a namespace that can no longer appear in the package's module graph.

- Move `TypeAvatar`'s image-variation lookup out of `@jitaspace/ui`. ([#735](https://github.com/joaomlneto/jitaspace/pull/735))

  `@jitaspace/ui` is documented as dependency-light and free of data fetching, but `TypeAvatar` ran an `swr` request against `images.evetech.net/types/<id>` to discover which variations a type offers — and `swr` was never declared as a dependency of the package.

  The component is now split along the same display-twin seam as `EveEntityNameDisplay` / `EveEntityName`. `TypeAvatar` in `@jitaspace/ui` renders a variation it is given (defaulting to `"icon"`) and performs no lookup; a new `TypeAvatar` in `@jitaspace/eve-components` owns the `swr` request and delegates to it, and pins a `variation` to skip the request entirely. The fetcher now also checks `response.ok` before parsing, instead of calling `.json()` on an error response.

  `apps/web` call sites and `EveEntityAvatar` import `TypeAvatar` from `@jitaspace/eve-components`; the six type-backed wrappers in `@jitaspace/ui` (`StarAvatar`, `StargateAvatar`, `StructureAvatar`, `StationAvatar`, `SolarSystemStarAvatar`, `PlanetAvatar`) all pin a variation and stay on the presentational component. Rendered output is unchanged.

  One call site was passing Mantine's `variant="render"` instead of `variation="render"`. Mantine types `variant` as a bare `string`, so the typo type-checked and silently fell through to the lookup; `ItemTypeLinkControl` now asks for the render it intended.

- Make `@jitaspace/ui`'s manifest describe what the package actually imports. ([#735](https://github.com/joaomlneto/jitaspace/pull/735))

  Sixteen dependencies were declared and never imported: `@mantine/carousel`, `@mantine/dates`, `@mantine/dropzone`, `@mantine/form`, `@mantine/notifications`, `@mantine/nprogress`, `@mantine/spotlight`, `@mantine/tiptap`, `embla-carousel-react`, and the seven `@tiptap/*` packages. They are removed — the README's claim that the package depends on "the Mantine/Tiptap UI ecosystem" was never true of the code.

  `humanize-duration` went the other way: `HumanDurationText` imports it, but only `@types/humanize-duration` was declared. It resolved anyway because the workspace uses `nodeLinker: hoisted`, so the root `node_modules` satisfied it — nothing in lint, type-check, build or `manypkg check` catches a missing runtime dependency under that layout. It is now declared.

## 1.2.0 — 2026-08-22

- Added `RaceAnchor` and `BloodlineAnchor`. Races and bloodlines are SDE reference data rather than ESI-resolvable entities, so they cannot route through `EveEntityAnchor`; both build the href from the id directly, with no name lookup. ([#725](https://github.com/joaomlneto/jitaspace/pull/725))

  `CorporationAnchor` now accepts an optional `corporationId`, matching `TypeAnchor`, `CharacterAnchor` and `FactionAnchor`. All three new/changed components render their children unlinked while the id is nullish, so a call site can no longer emit `/corporation/undefined` for `next/link` to prefetch. `CorporationAnchor` also drops the trailing slash from its href so it reads like every sibling anchor; that part is cosmetic, since `next/link` already normalised the slash away before the request was made.

  `EveEntityAnchor` now prefers the `category` prop over the category reported by `useEsiName`. That value is read off the resolved cache entry, so it stayed undefined until the name lookup landed and every typed anchor rendered `href="#"` in the meantime — even though the destination follows from the id alone.

## 1.1.3 — 2026-08-09

- Declare the `next` dependency both packages already import. ([#705](https://github.com/joaomlneto/jitaspace/pull/705))

  `@jitaspace/ui` imports `next/*` in 15 files and `@jitaspace/eve-icons` in one, but neither listed `next` in its manifest. The imports resolved anyway because the workspace uses `nodeLinker: hoisted`, which flattens every dependency into the root `node_modules` — so an undeclared package is indistinguishable from a declared one until that setting changes or the package is consumed outside this repo.

  `@jitaspace/eve-components` already declares `next: 16.2.6`, and the version is pinned exactly to match it and `apps/web` so `manypkg` stays happy. Each package declares it in the same section it already uses for React — `dependencies` for `ui`, `devDependencies` for `eve-icons` — rather than changing either package's existing convention.

  The lockfile shrinks by ~120 lines: `next` now resolves once with a single peer key instead of several, so the duplicate `next@16.2.6(...)` resolution entries collapse. No functional change.

## 1.1.2 — 2026-08-09

- Declare the static-image module types once instead of once per package. ([#703](https://github.com/joaomlneto/jitaspace/pull/703))

  `@jitaspace/eve-icons` ships TypeScript source, so every consumer compiles its icon modules — and each of those does `import RheaImage from "./rhea.png"`. A standalone `.d.ts` inside eve-icons is never loaded by a consumer's program, so each consumer grew its own copy of the declarations: three hand-written files totalling 155 lines, with a comment asking that they be kept in sync by hand.

  They already weren't. `eve-icons` and `eve-components` held byte-identical copies while `@jitaspace/ui`'s had quietly lost its `*.svg` block, and between them they declared five extensions (`svg`, `jpg`, `jpeg`, `webp`, `avif`) that nothing in the monorepo imports.

  The reference now lives on `createIconComponent`, the module every icon imports, so the declarations travel with the import graph and reach any consumer without a per-package file. It points at `next/image-types/global` — the same types `apps/web` already references, and the same ones Next injects into a generated `next-env.d.ts` — so there is nothing left to keep in sync. `apps/web` keeps its own reference, which is independently justified: it makes the types available to `tsc` and ESLint before `next build` regenerates that file.

  Verified by removing the line: `@jitaspace/ui` goes from 0 to 185 `Cannot find module './*.png'` errors, confirming the single reference is what carries the declarations across the package boundary. No functional change.

## 1.1.1 — 2026-08-09

- Stop the anchor prop types from rejecting Mantine's `style` prop. ([#700](https://github.com/joaomlneto/jitaspace/pull/700))

  All 25 anchor components declare their props as `AnchorProps & Omit<LinkProps, "href"> & Omit<React.HTMLProps<HTMLAnchorElement>, "ref" | "size">`. The two halves disagree about `style`: Mantine's is `MantineStyleProp` (which also allows an array of styles, or a function of the theme), while the DOM half is plain `CSSProperties`. Any caller that typed its own props from `AnchorProps` and spread them through therefore failed with TS2322.

  The DOM half's `style` is now omitted so the Mantine type wins, which is what these components actually forward to. `CSSProperties` remains assignable, so no existing call site changes.

## 1.1.0 — 2026-08-02

- Serve market group icons from the database, and address icon images by id. ([#678](https://github.com/joaomlneto/jitaspace/pull/678))
  - **`@jitaspace/db`** — `MarketGroup` gains an optional `iconId` foreign key to `Icon` (plus an index). ESI's market group endpoint has no icon, so the column is owned by the SDE ingest.
  - **`@jitaspace/background-jobs`** — `ingestSdeMarketGroups` populates `iconId` from `marketGroups.yaml`, dropping ids missing from `icons.yaml` the same way `ingestSdeTypes` does. `scrapeEsiMarketGroups` now excludes `iconId` from its local-vs-remote diff so it doesn't rewrite every row on each run.
  - **`@jitaspace/ui`** — `EveIconAvatar` now lives here. It builds its URL from the icon id (`icons.jita.space/icons/{iconId}`, served by `@jitaspace/icon-server`) instead of looking the icon file up in the SDE, so it issues no requests. `eveIconUrl` is exported alongside it, and `EveIconAvatarPlaceholder` uses icon id 0 — the server's own unknown-icon image.
  - **`@jitaspace/eve-components`** — **breaking**: `EveIconAvatar` moved to `@jitaspace/ui`; it no longer fetches, so it no longer belongs in the data-aware package. Import it from `@jitaspace/ui`. `MarketGroupAvatar` is unchanged for callers.

  Requires a schema push and a re-run of `ingest-sde-market-groups`; until that job runs the new column is null and market group icons fall back to the placeholder.

## 1.0.5 — 2026-07-05

- Add reusable solar-system security-status helpers (`securityStatusColor`, `securityStatusBand`, `formatSecurityStatus`, `isLightSecurityStatus`, `roundSecurityStatus`) and refactor `SolarSystemSecurityStatusBadge` to consume them, so the CCP security colour ramp lives in one place. ([#647](https://github.com/joaomlneto/jitaspace/pull/647))

## 1.0.4 — 2026-06-13

- Add `DogmaAttributeValue`, a component that formats EVE dogma attribute values for their unit. Item Type and Dogma Attribute pages now render resistances and percentages as "25%", multipliers as "+10%", volumes as "100 m³", and boolean flags as "Yes"/"No" instead of raw numbers. ([#563](https://github.com/joaomlneto/jitaspace/pull/563))

## 1.0.3 — 2026-06-10

- Fix the category page breadcrumbs showing a loading skeleton forever. `CategoryBreadcrumbs` was still passing `categoryId` to the now-presentational `CategoryName`, which only accepts a `name` prop. It now takes a `categoryName` prop (mirroring `GroupBreadcrumbs`), and the category page passes the name it already fetched server-side. ([#551](https://github.com/joaomlneto/jitaspace/pull/551))

## 1.0.2 — 2026-06-10

- feat(ui): add DateHoverCard — rich date tooltip with relative time, local timezone, and EVE Time (UTC) ([#550](https://github.com/joaomlneto/jitaspace/pull/550))

## 1.0.1 — 2026-06-07

- Upgrade Mantine from v8 to v9 (`@mantine/* 9.3.0`), which also requires TipTap v2 → v3 (`@tiptap/* 3.x`, the peer of `@mantine/tiptap@9`). Adapts the documented breaking changes (`Text`/`Anchor` `color` → `c`, `TypographyStylesProvider` → `Typography`, `Collapse` `in` → `expanded`) plus two undocumented ones (`useHeadroom` now returns `{ pinned }`; `Select`'s input role is now `combobox`). For TipTap v3, `TextStyle` becomes a named import and StarterKit's newly-bundled Link/Underline/HardBreak are disabled so they don't collide with the customized EVE extensions. The v8 look and feel is preserved via `v8CssVariablesResolver` (light variant), `defaultRadius: "sm"`, and `pauseResetOnHover="notification"`. ([#542](https://github.com/joaomlneto/jitaspace/pull/542))

## 1.0.0 — 2026-05-31

- 070b967: Decouple `@jitaspace/ui` from `@jitaspace/esi-client`
- Updated dependencies [4c46749]
- Updated dependencies [070b967]
- Updated dependencies [ecfc186]
- Updated dependencies [13f2f2a]

## 0.1.3 — 2026-05-25

- d197156: Re-enable and fix the main Spotlight search
- Updated dependencies [d197156]

## 0.1.2 — 2026-05-25

- b659f2d: Restore entity avatars in Select components for Mantine v7+

## 0.1.1 — 2026-05-25

- Updated dependencies
