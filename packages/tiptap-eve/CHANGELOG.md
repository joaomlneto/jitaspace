# @jitaspace/tiptap-eve

## 0.2.4 — 2026-12-26

- Fix the package crashing on load with `require()`: `import_extension_link.default.configure is not a function`. The CommonJS build read the default export of three Tiptap extensions, which Node resolves to the whole module object. Version 0.1.6 fails the same way with `import` in Node, because it had no `exports` map and always loaded the CommonJS build.

## 0.2.3 — 2026-12-13

- Build and type-check with TypeScript 6.0. No runtime or public-type changes. Each package's tsconfig now lists the ambient `types` (and the DOM `lib`, where used) it relies on, since TypeScript 6 no longer includes every installed `@types/*` package automatically. ([#1011](https://github.com/joaomlneto/jitaspace/pull/1011))

## 0.2.2 — 2026-11-08

- Raise the `@tiptap/*` dependency floor to `^3.33.0`, which includes the fix for GHSA-cp6q-959q-f8rh. All `@tiptap/*` packages move together; mixing versions breaks the extension types. ([#937](https://github.com/joaomlneto/jitaspace/pull/937))

## 0.2.1 — 2026-11-03

- In-game contract links (`contract:…//<id>`) now point to `/contracts/<id>`, the contract's page on the new contracts browser. The old `/contract/<id>` still redirects there. ([#911](https://github.com/joaomlneto/jitaspace/pull/911))

## 0.2.0 — 2026-10-07

- Links to a faction in EVE mail now open the faction's page, and the mail editor has a new button for linking a faction. Reopening a link button on an existing link and saving it no longer breaks the link. ([#845](https://github.com/joaomlneto/jitaspace/pull/845))

## 0.1.17 — 2026-08-23

- Declare the `@tiptap/pm` peer where Tiptap is actually used. ([#735](https://github.com/joaomlneto/jitaspace/pull/735))

  `@tiptap/pm` is a hard peer dependency of both `@tiptap/core` and `@tiptap/react`, pinned to an exact version. `@jitaspace/ui` was the only workspace declaring it — and it never imported a line of Tiptap, so pruning its unused dependencies left the peer satisfied by nobody. Under `nodeLinker: hoisted` with `strictPeerDependencies: false` that still resolves, silently, from the transitive copy; it would break the day the chain supplying it changes. It is now declared by `@jitaspace/tiptap-eve` and `@jitaspace/web`, which are the workspaces that build on Tiptap.

  Also cleaned up two leftovers in `@jitaspace/ui`: `postcss`, `postcss-preset-mantine` and `postcss-simple-vars` were unused devDependencies (the package has no postcss config and no stylesheet of any kind), and `jest.config.ts` still carved a `transformIgnorePatterns` exception for `@tiptap`, a namespace that can no longer appear in the package's module graph.

## 0.1.16 — 2026-08-22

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

## 0.1.15 — 2026-08-20

- build: run the publishable packages' build on `prepack`, not `prepublishOnly` ([#720](https://github.com/joaomlneto/jitaspace/pull/720))

  `prepublishOnly` does not run for `pack`, and `dist/` is gitignored — so in a
  fresh clone `pnpm pack` silently produced a tarball containing only
  `package.json`, `README.md` and `LICENSE`, with no code, while its manifest
  still advertised `main: ./dist/index.cjs`. Nothing warned at any step.

  `prepack` runs for `pnpm pack`, `npm pack` and `pnpm publish` alike, so packing
  and publishing now both build first. (Keeping both hooks would build twice on
  publish, so this replaces rather than adds.)

## 0.1.14 — 2026-08-07

- Stop `tsc --noEmit` from type-checking the package's own `dist/` bundle. The tsconfig declared `"exclude": ["node_modules"]`, which _replaces_ rather than extends the list inherited from `@jitaspace/tsconfig/base.json`. Combined with `"include": ["."]` and `checkJs`, that meant every `tsup` build left the gitignored bundle in the program and `pnpm type-check` reported ~1900 phantom errors in generated output. The exclude now lists the generated directories explicitly. ([#694](https://github.com/joaomlneto/jitaspace/pull/694))

  Note that an inherited `exclude` can never fix this: relative paths in an extended config resolve against the directory of the config that declared them, so the base's entries point at `tooling/tsconfig/` for every consumer. Each package has to spell out its own list.

## 0.1.13 — 2026-08-06

- fix(tiptap-eve): decode EVE's `#AARRGGBB` colors and stop pinning body text to white ([#693](https://github.com/joaomlneto/jitaspace/pull/693))

  `fromEveColor` passed any 8-digit `#` hex straight through to CSS. EVE writes
  colors alpha-FIRST, so CSS read them as `#RRGGBBAA` and scrambled the hue — the
  real PLEX description's `#ff3399cc` (opaque EVE blue `#3399cc`) rendered as
  80%-opacity hot pink.
  - 8-digit `#` values are now decoded as EVE ARGB, matching the existing `0x`
    branches. The alpha byte is dropped rather than translated: EVE uses it to dim
    text against the client's near-black UI, and compositing it against a web
    background only pushes already-pale text further toward invisible.
  - Pass-through is narrowed to valid CSS hex lengths (3 and 6 digits). 5- and
    7-digit values previously slipped through and the browser silently dropped the
    declaration.
  - A decoded near-white color (EVE's `#bfffffff` body text) no longer emits a
    `color` declaration at all, so the text inherits the theme's foreground. The
    original EVE color string is still kept on the span, so mail composition
    round-trips losslessly.

  For `@jitaspace/web`: fixed colored text in mail, character bios and item
  descriptions. Some colors were rendered as the wrong hue entirely, and EVE's
  standard body-text color came out white — invisible on the light theme.

- feat(tiptap-eve): recognize `bookmarkFolder:` links in EVE mail ([#693](https://github.com/joaomlneto/jitaspace/pull/693))

  `bookmarkFolder:` was missing from `EveLink`'s protocol allowlist, so TipTap's
  Link extension stripped the mark from a real mail's
  `<a href="bookmarkFolder:7102471">MC Deputy Training</a>`. The label survived as
  bare text, silently losing both its affordance and MailMessageViewer's link
  coloring.

  Registered as lowercase `bookmarkfolder`, matching the other schemes — linkifyjs
  v4 throws at editor construction on any non-lowercase name, and matching is
  case-insensitive so the camelCase href in mail content still resolves.

  A shared bookmark folder has no web equivalent, so `renderEveHref` leaves the
  href intact and `MailMessageViewer` intercepts the click with an explanatory
  alert, as it does for `shipSkinListing:` and `fleet:`. It takes the internal link
  color, like the similarly client-only `fitting:`.

  For `@jitaspace/web`: shared bookmark folder links in mail are now shown as
  links, and clicking one explains that it can only be opened in the EVE Online
  client.

## 0.1.12 — 2026-07-20

- fix(tiptap-eve): harden EveFont against CSS injection from crafted EVE HTML ([#650](https://github.com/joaomlneto/jitaspace/pull/650))

  The `EveFontColor` mark built an inline `style` from attacker-controlled `<font>`
  attributes (mail bodies, character bios) without validation, letting a payload
  break out of the `color:` / `font-size:` declaration and inject arbitrary CSS
  (a full-viewport fixed overlay for clickjacking, plus an external `url(...)`
  tracking request on view).
  - `fromEveColor` now only ever returns an empty string or a plain hex color.
    The two valid EVE formats still convert (now both require the `0x` prefix),
    plain `#rgb`/`#rrggbb[aa]` passes through, and anything else is rejected. The
    null/empty guard that prevented a prior production crash on color-less
    `<font size="14">` headers is preserved.
  - `size` is coerced to a bounded positive number (clamped to 72pt) before use,
    so it can no longer inject CSS.
  - Raw `color`/`size` attributes are no longer spread onto the rendered `<span>`;
    the original EVE color string is re-attached only when it passed validation,
    keeping mail composition round-trips lossless.

  For `@jitaspace/web`: hardened the rendering of EVE-formatted text (mail and
  character bios) so a crafted message can no longer inject page-wide styling or
  hidden tracking requests.

## 0.1.11 — 2026-06-21

- `useEveEditor` now returns `Editor | null` instead of `Editor`. With the default
  `immediatelyRender: false`, TipTap creates the editor in a post-mount effect, so
  it is `null` on the first render. TipTap's `useEditor` only narrows to the
  nullable overload for a literal `immediatelyRender: false`; spreading caller
  `options` widened it back to the non-null overload, so the returned type lied.
  Consumers must now guard `editor?.…` (they already did, but the type no longer
  flags those guards as unnecessary). ([#629](https://github.com/joaomlneto/jitaspace/pull/629))

## 0.1.10 — 2026-06-21

- Fixed the Description tab (and other EVE rich-text content like mails and bios) failing to load when the text contained a `<font size=...>` heading with no colour — for example the PLEX item description. Such headings are common in EVE descriptions and previously crashed the rich-text renderer. ([#628](https://github.com/joaomlneto/jitaspace/pull/628))

## 0.1.9 — 2026-06-19

- Fixed a crash when viewing character descriptions and EVE mails. ([#610](https://github.com/joaomlneto/jitaspace/pull/610))

  The rich-text renderer read the editor's HTML before the editor finished
  initializing, which threw on the first render and took the page down. The
  renderer now waits for the editor to be ready, so descriptions and mail
  bodies display correctly.

## 0.1.8 — 2026-06-14

- Resolve SonarCloud code-quality findings (reduced cognitive complexity, `Number.parseInt`/`Number.parseFloat`, and other lint-rule fixes). No functional change. ([#570](https://github.com/joaomlneto/jitaspace/pull/570))

## 0.1.7 — 2026-06-07

- Upgrade Mantine from v8 to v9 (`@mantine/* 9.3.0`), which also requires TipTap v2 → v3 (`@tiptap/* 3.x`, the peer of `@mantine/tiptap@9`). Adapts the documented breaking changes (`Text`/`Anchor` `color` → `c`, `TypographyStylesProvider` → `Typography`, `Collapse` `in` → `expanded`) plus two undocumented ones (`useHeadroom` now returns `{ pinned }`; `Select`'s input role is now `combobox`). For TipTap v3, `TextStyle` becomes a named import and StarterKit's newly-bundled Link/Underline/HardBreak are disabled so they don't collide with the customized EVE extensions. The v8 look and feel is preserved via `v8CssVariablesResolver` (light variant), `defaultRadius: "sm"`, and `pauseResetOnHover="notification"`. ([#542](https://github.com/joaomlneto/jitaspace/pull/542))

## 0.1.6 — 2026-05-25

- feat(tiptap-eve): add support for structure links in renderEveHref

## 0.1.5 — 2026-05-25

- 7859f5d: Fix repository URL in package.json

## 0.1.4 — 2026-05-25

- fb317df: Add repository field to package.json

## 0.1.3

### Patch Changes

- fdfec1b: Bundle MIT LICENSE file in published package

## 0.1.2

### Patch Changes

- 219a51b: Update README with full API docs, correct dependencies, and npm badges

## 0.1.1

### Patch Changes

- 6134ff7: Update all non-major dependencies
