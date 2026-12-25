# @jitaspace/auth

## 0.4.2 — 2026-08-22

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

## 0.4.1 — 2026-08-20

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

## 0.4.0 — 2026-06-21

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

## 0.3.0 — 2026-06-15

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
- Updated dependencies [ecfc186]
