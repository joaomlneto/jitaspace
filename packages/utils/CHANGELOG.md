# @jitaspace/utils

## 0.1.2 — 2026-08-23

- Follow-ups from an independent review of the avatar-size fix. ([#735](https://github.com/joaomlneto/jitaspace/pull/735))

  **HiDPI.** Requesting an image at the avatar's CSS pixel size left six avatars between 48px and 128px upscaled on 2x displays, where the old 1024 fallback had made them crisp by accident. `EveImageServerAvatar` now emits a `srcSet` with `1x` and `2x` candidates, so the browser picks by its own `devicePixelRatio` and still fetches exactly one image. Reading `devicePixelRatio` in JS instead would either mismatch on hydration or download the 1x image before upgrading it. The candidate is dropped when both collapse to the same URL at the clamp's floor or ceiling.

  **Non-positive lengths.** `getAvatarSize({ size: 0 })` fell back to the default size but `getAvatarSize({ size: "0" })` returned 1024 — the exact over-fetch the original fix set out to remove. `parseCssLength` now reports a readable-but-non-positive length as its own value so both paths reach the default; only genuinely unreadable values (`"auto"`, `"100%"`) keep the 1024 fallback.

  **Unit case.** CSS units are case-insensitive; the pattern was not, so `"16PX"` resolved to 1024. It now matches case-insensitively. `em` remains approximated as `rem`, which is documented at the helper — it is relative to the element's own font size, which is not knowable there, and the approximation beats the unreadable fallback.

- Make the avatar CSS-length pattern backtrack linearly. ([#735](https://github.com/joaomlneto/jitaspace/pull/735))

  The length parser added to `getAvatarSize` used `/^\s*(\d*\.?\d+)\s*(px|rem|em)?\s*$/`, which CodeQL correctly flagged as a polynomial-time regular expression on library input. It has two ambiguities: `\d*\.?\d+` can split a run of digits many ways once the overall match fails, and with the optional unit absent two `\s*` groups sit adjacent. Measured on a failing input of 50,000 digits it took 15.3 seconds.

  The pattern is now `/^(\d+(?:\.\d+)?|\.\d+)(px|rem|em)?$/` against a trimmed string: the two number alternatives start with different characters, the optional fraction needs a literal `.` so `\d+` cannot re-split, and no whitespace is matched at all. The same input now takes 0.32ms.

  One accepted input changed: a space between the number and its unit (`"48 px"`) is no longer read as a length. CSS does not permit one.

- Read numeric and CSS-length avatar sizes as pixels in `getAvatarSize`. ([#735](https://github.com/joaomlneto/jitaspace/pull/735))

  Mantine's `size` prop accepts a named size (`"md"`), a raw pixel number (`64`) or a CSS length (`"1rem"`). `getAvatarSize` only handled the first: it looked `size` up as a key in the named-size map, and anything absent fell through to the `1024` default. Every numeric and `rem` size in the app therefore resolved to 1024 — 39 numeric call sites and 5 `"1rem"` ones.

  That number is not cosmetic. `EveImageServerAvatar` feeds it to `esiImageSizeClamp` to choose the resolution it requests from the EVE image server, so `<CharacterAvatar size={20} />` asked for a 1024x1024 portrait. `EveEntityAvatar` and `EveMailSenderAvatar` feed it to the `width`/`height` of their fallback SVG icons, so the same prop drew a 1024px icon where a 24px one was wanted.

  `getAvatarSize` now returns a number size directly, parses `px`/`rem`/`em`/unitless length strings, and keeps the `1024` fallback only for values it genuinely cannot read. Non-positive sizes fall back to the default rather than producing `NaN` downstream.

  Two existing tests asserted the old behaviour and were rewritten: a numeric size no longer resolves through a string-coerced key lookup (`{ 32: 500 }` with `size={32}` now yields `32`, not `500`), since Mantine's numeric size means pixels.

## 0.1.1 — 2026-06-05

- feat(packages): add @jitaspace/sde-utils package with SDE download/extract/parse utilities ([#530](https://github.com/joaomlneto/jitaspace/pull/530))
