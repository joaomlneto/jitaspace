# @jitaspace/auth-utils

## 0.7.0 — 2026-12-26

- feat(auth-utils): prove possession of an EVE SSO token without revealing it ([#1019](https://github.com/joaomlneto/jitaspace/pull/1019))

  Two new exports let a user show a server that they hold a valid EVE SSO access
  token, without the server ever receiving something ESI would accept:
  - `createEveSsoPossessionProof(token, { audience, nonce })` replaces the token's
    RSA signature with a Guillou-Quisquater zero-knowledge proof of knowing it. It
    runs in browsers.
  - `verifyEveSsoPossessionProof(proof, { audience, nonce, clientId })` checks the
    proof against EVE's JWKS and returns the token's claims. It throws on every
    failure, and `clientId` is required.

  Both throw the new `EveSsoPossessionProofError`, whose `code` (typed
  `EveSsoPossessionProofErrorCode`) says what was wrong. Errors from the key
  resolver pass through unchanged. A failed fetch can be retried, but
  `ERR_JWKS_NO_MATCHING_KEY` is something any sender can cause, so treat it as a
  rejection.

  Proofs use OpenPubkey's `GQ256` JWT format with two extra header parameters,
  `pop_aud` and `pop_nonce`. The nonce has to be single-use, which is the caller's
  job: the library cannot detect replay. Read the limits in the README before
  relying on a proof, above all that it shows possession of a token and not
  ownership of a character.

  Adds dependencies on `@noble/curves` and `@noble/hashes`, loaded with a dynamic
  `import()` like `jose`, so they are only loaded when a function that needs them is
  called. A bundler that writes a single file may still include them, for example
  when it loads this package through `require()`.

  The two new functions need Node.js 20.19 or later. Nothing else in the package
  changes, but both dependencies declare that version in `engines`, so package
  managers that enforce it (Yarn 1, or npm and pnpm with `engine-strict`) will not
  install this package on an older one.

  The README now also says that `exchangeEveSsoToken` and `refreshEveSsoToken`
  belong on a server, since they take the EVE client secret.

## 0.6.2 — 2026-12-13

- Build and type-check with TypeScript 6.0. No runtime or public-type changes. Each package's tsconfig now lists the ambient `types` (and the DOM `lib`, where used) it relies on, since TypeScript 6 no longer includes every installed `@types/*` package automatically. ([#1011](https://github.com/joaomlneto/jitaspace/pull/1011))

## 0.6.1 — 2026-11-21

- Fixed the site search, and every other check of what a character has shared, failing with an error for a character signed in without granting any scopes. ([#969](https://github.com/joaomlneto/jitaspace/pull/969))

  For developers: `getEveSsoAccessTokenPayload` and `verifyEveSsoAccessToken` now always return `scp` as a list, as its type says. EVE writes a list only when a token grants several scopes: a lone scope is a bare string and a token with none has no claim, so `scp.includes(scope)` matched substrings on the first and threw on the second.

## 0.6.0 — 2026-08-22

- feat(auth-utils): remove the Node `Buffer` requirement ([#721](https://github.com/joaomlneto/jitaspace/pull/721))

  `Buffer` was used as a bare global in three places — building the Basic auth
  header for both token calls, and base64-decoding the JWT payload. That made the
  package Node-only, which is worst for `getEveSsoAccessTokenPayload`: it is
  imported by client-side code and works in Next.js only because Next polyfills
  `Buffer` into client bundles. A Vite app, a Cloudflare Worker without
  `nodejs_compat`, or Deno without `--unstable-node-globals` would throw
  `ReferenceError: Buffer is not defined` from a function that is otherwise pure
  string arithmetic.

  All three now use web-standard `atob`/`btoa` with `TextEncoder`/`TextDecoder`.
  Two details that a naive swap gets wrong, and that this handles:
  - **JWT segments are base64url.** They use the `-`/`_` alphabet and drop
    padding. `Buffer.from(x, "base64")` tolerated that silently; `atob` throws
    `InvalidCharacterError`. The alphabet is translated and padding restored
    before decoding.
  - **`atob`/`btoa` are Latin-1.** `btoa` throws on any code point above U+00FF,
    and `atob` returns a binary string — so a client secret or character name
    containing non-ASCII would fail or come back as mojibake. The
    `TextEncoder`/`TextDecoder` steps make both paths UTF-8, matching `Buffer`'s
    behaviour exactly.

  Verified byte-for-byte against `Buffer` across ASCII, Latin-1, CJK and emoji
  inputs and every padding remainder, and by running the built bundle with the
  `Buffer` global deleted.

  `getEveSsoAccessTokenPayload` also now honours its `| null` return type for
  every malformed token, not just a missing segment. Decoding can fail on invalid
  base64 or invalid JSON, and since the token is untrusted input neither should
  escape as a throw — previously a malformed payload threw from a function whose
  signature promised otherwise.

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

- feat(auth-utils): surface EVE's token errors, and drop the app-internal schema ([#721](https://github.com/joaomlneto/jitaspace/pull/721))

  **`EveSsoTokenError`.** `exchangeEveSsoToken` and `refreshEveSsoToken` threw a
  fixed-string `Error`, discarding both the HTTP status and EVE's RFC 6749 §5.2
  `{error, error_description}` body. That made a permanently revoked refresh token
  indistinguishable from a passing 5xx, so the web app treated every failure as
  transient and retried a doomed refresh every 30 seconds without ever flagging
  the session for re-authentication.

  Both calls now throw an `EveSsoTokenError` carrying `status`, `error`,
  `errorDescription`, and a `requiresReauthentication` helper for the
  `invalid_grant` case. `refreshTokenApiRouteHandler` maps that onto the `410` it
  already returns for over-age tokens, which `apps/web` already translates into
  `requires-reauth` — so a revoked token now marks the session expired instead of
  looping. The body is read with `text()` and parsed inside a `try`, never a bare
  `response.json()`: EVE 5xx responses and CDN edges return HTML, which would
  otherwise turn a clean auth error into a `SyntaxError`. The unconditional
  `console.error` in both helpers is gone; a library should report through the
  error it throws.

  **Exported result types.** `SsoTokenSuccessResult` and
  `SsoRefreshTokenSuccessResult` were emitted into the `.d.ts` but left out of its
  export list, so consumers could not name the return types.

  **`tokenRefreshDataSchema` moved to `@jitaspace/auth`.** It describes this
  application's sealed cookie (camelCase `{accessTokenExpiration, refreshToken}`),
  not anything EVE sends — its only consumer is `refreshTokenApiRouteHandler`, in
  a package that is private and unpublished. Removing it drops `zod` as a runtime
  dependency of `@jitaspace/auth-utils` entirely, leaving `jose` and
  `@jitaspace/esi-metadata`. `@jitaspace/auth` now declares the `zod` it was
  already importing.

## 0.5.0 — 2026-08-20

- build: run the publishable packages' build on `prepack`, not `prepublishOnly` ([#720](https://github.com/joaomlneto/jitaspace/pull/720))

  `prepublishOnly` does not run for `pack`, and `dist/` is gitignored — so in a
  fresh clone `pnpm pack` silently produced a tarball containing only
  `package.json`, `README.md` and `LICENSE`, with no code, while its manifest
  still advertised `main: ./dist/index.cjs`. Nothing warned at any step.

  `prepack` runs for `pnpm pack`, `npm pack` and `pnpm publish` alike, so packing
  and publishing now both build first. (Keeping both hooks would build twice on
  publish, so this replaces rather than adds.)

- fix(auth-utils): bind `verifyEveSsoAccessToken` to a specific EVE application ([#720](https://github.com/joaomlneto/jitaspace/pull/720))

  `verifyEveSsoAccessToken` checked only the constant `aud` value `"EVE Online"`,
  which every EVE SSO token carries for every third-party application. A
  validly-signed token minted for a _different_ EVE application therefore passed
  verification — token substitution.

  `verifyEveSsoAccessToken` now accepts a `clientId` option; when supplied, the
  token's `azp` (authorized party) must equal it, so a successful verification
  proves the token was issued to _your_ application. It is checked in addition to
  the existing `iss`/`aud`/`exp` claims and throws jose's `JWTClaimValidationFailed`
  on mismatch. `@jitaspace/auth` passes it at both call sites (`completeLoginFlow`
  and `refreshTokenApiRouteHandler`).

  The option is opt-in, so existing behaviour is unchanged when it is omitted —
  but omitting it is only safe for a token you just obtained yourself from
  `exchangeEveSsoToken` / `refreshEveSsoToken`. Anything verifying a token supplied
  by a client should pass `clientId`.

  Also fixes `EveSsoAccessTokenPayload.aud`, which was typed `string` even though
  EVE may issue an array.

## 0.4.1 — 2026-08-07

- Align the tsconfig `exclude` list with the rest of the monorepo so `tsc --noEmit` can never pick up generated output. Each package now excludes `node_modules`, `build`, `dist` and `coverage`; previously `build` was missing everywhere and `coverage` was missing from `@jitaspace/db`. ([#694](https://github.com/joaomlneto/jitaspace/pull/694))

  No behaviour change today — these packages already excluded `dist`, so nothing was being mis-checked. This is preventative: `exclude` _replaces_ rather than extends the list inherited from `@jitaspace/tsconfig/base.json` (relative paths in an extended config resolve against the directory of the config that declared them, so the base's entries point at `tooling/tsconfig/` for every consumer). A package that omits an entry therefore silently type-checks that directory the first time something writes to it, which is what happened to `@jitaspace/tiptap-eve`.

## 0.4.0 — 2026-06-21

- feat(auth-utils): publish @jitaspace/auth-utils as a public npm package ([#583](https://github.com/joaomlneto/jitaspace/pull/583))

  Adds a tsup build step (CJS + ESM + types), removes the private flag, and adds publishConfig/files/repository metadata plus a bundled MIT LICENSE. Declares the previously-undeclared `zod` runtime dependency and drops the unused `next`/`react`/`react-dom` dependencies. Keeps `@jitaspace/esi-metadata` for the `ESIScope` type.

  Note `@jitaspace/esi-metadata` must be released in the same batch: `workspace:*` packs as an exact version pin, so publishing `auth-utils` on its own produces a tarball that 404s at install time. Release both via the root `pnpm publish-packages`, then smoke-install the published package — in-repo CI resolves through the workspace symlink and cannot catch this.

## 0.3.0 — 2026-06-21

- refactor(auth): environment-agnostic auth + scope narrowing & JWKS verification ([#555](https://github.com/joaomlneto/jitaspace/pull/555))

  `@jitaspace/auth` no longer reads environment variables. `apps/web` reads and
  validates its own env and passes `eveClientId` / `eveClientSecret` /
  `nextAuthSecret` into the auth functions as arguments.

  New EVE SSO token capabilities in `@jitaspace/auth-utils`:
  - `refreshEveSsoToken` accepts an optional `scopes` to request a _subset_ of the
    originally-granted scopes on refresh (least privilege). The route handler
    `refreshTokenApiRouteHandler` forwards it via `config.scopes`.
  - `verifyEveSsoAccessToken` verifies an access token's signature against EVE's
    JWKS plus the `iss` / `aud` / `exp` claims (pinned to RS256/ES256).
    `completeLoginFlow` and `refreshTokenApiRouteHandler` now verify EVE-issued
    tokens before trusting their claims; the sync `getEveSsoAccessTokenPayload`
    decoder is kept for client-side reads.

  Also scrubs stale `next-auth` references from the package docs (it had already
  been replaced by the custom SSO flow).

## 0.2.1 — 2026-06-15

- refactor(auth): remove the Next.js dependency from the auth layer ([#598](https://github.com/joaomlneto/jitaspace/pull/598))

  `@jitaspace/auth` and `@jitaspace/auth-utils` no longer depend on `next`, so the
  authentication logic is framework-agnostic and reusable by a future second
  consumer (e.g. a mobile backend).
  - `@jitaspace/auth` — `refreshTokenApiRouteHandler` now takes and returns Web
    standard `Request`/`Response` (`(request: Request) => Promise<Response>`,
    using `Response.json()`), replacing the Next.js Pages Router
    `(req: NextApiRequest, res: NextApiResponse)` signature. This drops the only
    `next` import in the package.
  - `@jitaspace/auth-utils` — removed an unused `next` dependency (it imported
    nothing from it).
  - `@jitaspace/web` — the SSO token-refresh server action now invokes the handler
    with a `Request` and reads the `Response`, removing the hand-rolled
    `NextApiResponse` adapter. No user-facing behaviour change.

## 0.2.0 — 2026-05-31

- ecfc186: Replace `next-auth` with a self-hosted EVE Online SSO OAuth2 flow (authorization code + PKCE).
