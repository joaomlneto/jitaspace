# @jitaspace/auth-utils

[![npm version](https://img.shields.io/npm/v/@jitaspace/auth-utils)](https://www.npmjs.com/package/@jitaspace/auth-utils)
[![npm downloads](https://img.shields.io/npm/dm/@jitaspace/auth-utils)](https://www.npmjs.com/package/@jitaspace/auth-utils)
[![license](https://img.shields.io/npm/l/@jitaspace/auth-utils)](./LICENSE)

Framework-agnostic [EVE Online](https://www.eveonline.com) SSO token utilities — exchange authorization codes, refresh and cryptographically verify access tokens, and decode ESI JWT payloads.

## Installation

```bash
npm install @jitaspace/auth-utils
# or
pnpm add @jitaspace/auth-utils
```

Requires only web-standard globals — `fetch`, `atob`/`btoa` and `TextEncoder`/`TextDecoder` — so it runs unmodified on Node.js 18+, in browsers, on Deno, and on edge runtimes such as Cloudflare Workers. No Node `Buffer`, and no framework dependency. The two possession-proof functions, `createEveSsoPossessionProof` and `verifyEveSsoPossessionProof`, need Node.js 20.19 or later, because the `@noble` packages they use do. Package managers that enforce a dependency's `engines` (Yarn 1, or npm and pnpm with `engine-strict`) will not install this package at all on an older version.

`verifyEveSsoAccessToken` and `verifyEveSsoPossessionProof` belong on a server: a check that runs on the user's machine proves nothing to you. `createEveSsoPossessionProof` is meant to run wherever the token is, browsers included. All three load `jose` on first use, fetch EVE's JWKS, and need Web Crypto, which browsers only offer on secure pages (HTTPS or localhost). `exchangeEveSsoToken` and `refreshEveSsoToken` also belong on a server, because they take your EVE client secret. `getEveSsoAccessTokenPayload`, the error classes and the constants are safe to use client-side.

## Overview

Small helpers around the [EVE Online SSO OAuth2 flow](https://docs.esi.evetech.net/docs/sso/).

| Export                        | Description                                                                                                                                              |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `exchangeEveSsoToken`         | Exchange an authorization code (with PKCE `code_verifier`) for access/refresh tokens                                                                     |
| `refreshEveSsoToken`          | Refresh an access token, optionally narrowing to a subset of the granted `scopes`                                                                        |
| `getEveSsoAccessTokenPayload` | Decode an EVE SSO access token's JWT payload (typed, including `scp: ESIScope[]`) — no signature check                                                   |
| `verifyEveSsoAccessToken`     | Cryptographically verify an access token against EVE's JWKS (signature + `iss`/`aud`/`exp`, and `azp` when given a `clientId`); server-only, uses `jose` |
| `createEveSsoPossessionProof` | Turn an access token into a proof of holding it, which reveals its claims but not the token                                                              |
| `verifyEveSsoPossessionProof` | Verify such a proof and return the token's claims; throws on every failure                                                                               |
| `EveSsoTokenError`            | Thrown by `exchangeEveSsoToken` and `refreshEveSsoToken` when EVE rejects the request; carries `status` and the RFC 6749 `error` payload                 |
| `EveSsoPossessionProofError`  | Thrown by the two possession-proof functions; carries a `code`, and the `claim` at fault when the code is `claim_invalid`                                |

Types: `EveSsoAccessTokenPayload`, `EveSsoPossessionProofErrorCode`, `SsoTokenSuccessResult`, `SsoRefreshTokenSuccessResult`.
Constants: `TOKEN_ENDPOINT`, `REFRESH_TOKEN_ENDPOINT`, `EVE_SSO_JWKS_URI`, `EVE_SSO_ISSUERS`, `EVE_SSO_AUDIENCE`.

## Usage

```ts
import {
  exchangeEveSsoToken,
  getEveSsoAccessTokenPayload,
  refreshEveSsoToken,
} from "@jitaspace/auth-utils";

// Exchange an authorization code received on the SSO callback
const tokens = await exchangeEveSsoToken({
  eveClientId: process.env.EVE_CLIENT_ID!,
  eveClientSecret: process.env.EVE_CLIENT_SECRET!,
  code,
  codeVerifier,
});

// Inspect the granted scopes
const payload = getEveSsoAccessTokenPayload(tokens.access_token);
const canReadMail = payload?.scp.includes("esi-mail.read_mail.v1") ?? false;

// Later, refresh the access token
const refreshed = await refreshEveSsoToken({
  eveClientId: process.env.EVE_CLIENT_ID!,
  eveClientSecret: process.env.EVE_CLIENT_SECRET!,
  refreshToken: tokens.refresh_token,
});
```

### Handling refresh failures

A refresh can fail two very different ways, and retrying only helps for one of
them. `EveSsoTokenError` carries EVE's [RFC 6749 §5.2](https://datatracker.ietf.org/doc/html/rfc6749#section-5.2)
payload so you can tell them apart:

```ts
import { EveSsoTokenError, refreshEveSsoToken } from "@jitaspace/auth-utils";

try {
  await refreshEveSsoToken({ eveClientId, eveClientSecret, refreshToken });
} catch (error) {
  if (error instanceof EveSsoTokenError && error.requiresReauthentication) {
    // `invalid_grant`: the user revoked the application or changed their
    // password. EVE will never renew this token — drop the session and
    // prompt a fresh login. Retrying loops forever.
    return promptReauthentication();
  }
  throw error; // transient (5xx, network) — safe to retry
}
```

### Verifying a token you did not mint

Pass `clientId` whenever the token arrived from somewhere else — most
importantly an inbound `Authorization: Bearer` header. Every EVE SSO token
carries the same `"EVE Online"` audience, so without it a token issued to a
_different_ EVE application verifies successfully:

```ts
const payload = await verifyEveSsoAccessToken(token, {
  clientId: process.env.EVE_CLIENT_ID!,
});
```

### Proving possession of a token without revealing it

A user can show your server that they hold a valid EVE access token without
handing it over. The proof is the token with its RSA signature replaced by a
zero-knowledge proof of knowing that signature. You can read its claims
(character, scopes, client ID), but ESI does not accept it.

The verifier starts by issuing a challenge:

```ts
// Verifier: at least 128 random bits, stored against this login attempt
const nonce = crypto.randomUUID() + crypto.randomUUID();
```

The user's side, which holds the token, answers it:

```ts
import { createEveSsoPossessionProof } from "@jitaspace/auth-utils";

const proof = await createEveSsoPossessionProof(accessToken, {
  // Who you know you are talking to. Never copy this from the challenge.
  audience: "https://verifier.example",
  nonce,
});
// Send `proof`, and only `proof`. Never the access token.
```

The verifier checks the answer:

```ts
import {
  EveSsoPossessionProofError,
  verifyEveSsoPossessionProof,
} from "@jitaspace/auth-utils";

// Take the nonce out of storage first, so that it cannot be used again.
const nonce = await consumeNonce(loginAttemptId);

try {
  const claims = await verifyEveSsoPossessionProof(proof, {
    audience: "https://verifier.example", // from your own configuration
    nonce,
    clientId: "<EVE client ID of an application you trust>",
  });
  console.log(`${claims.name} is signed in`);
} catch (error) {
  if (error instanceof EveSsoPossessionProofError) {
    return reject(error.code); // the proof is no good
  }
  if (error instanceof Error && "code" in error) {
    // The proof does not name exactly one of EVE's keys. Anyone can send such a
    // proof, so reject it too. If EVE has just changed its keys an honest proof
    // can end up here, and a new challenge will work shortly.
    if (
      error.code === "ERR_JWKS_NO_MATCHING_KEY" ||
      error.code === "ERR_JWKS_MULTIPLE_MATCHING_KEYS"
    ) {
      return reject("unknown_key");
    }
  }
  // The proof was not judged, e.g. because EVE's keys could not be fetched.
  // Verify it again with the same `nonce`, or issue a new challenge.
  throw error;
}
```

Know what a proof does and does not tell you:

- **It shows possession of a token, not ownership of the character.** Any
  application or server that has held the raw token can create a proof. That is
  why `clientId` is required, and why it must name an application you trust.
- **The nonce must be unpredictable and single-use.** Generate at least 128
  random bits, tie them to the login attempt, expire them quickly, and consume
  them when used. The library cannot detect replay.
- **The prover sets `audience` from its own knowledge of who it is talking to.**
  Copying it from the challenge message would let a malicious site relay a proof
  to another one.
- **Claims are visible.** Whoever sees the proof can read every claim in the
  token, including the character's name and ID, owner hash, scopes, client ID and
  token ID.
- **A proof is lasting evidence, and not only for you.** Anyone who gets hold of
  one can check it against EVE's public key, and so learn that a holder of this
  token answered your challenge. Using up the nonce does not change that, nor
  does the token expiring. Do not log, store or forward proofs: discard them once
  verified.
- **Revocation is not visible.** A proof can be made from a revoked token until
  the token's `exp`.
- **`BigInt` arithmetic is not constant-time.** Do not run the prover where an
  attacker can measure its timing precisely, such as a service that creates
  proofs on request.
- **Never send the raw token alongside the proof.** That gives away exactly what
  the proof protects.

Both functions fetch EVE's public keys by default. As of December 2026 EVE serves
them with `Access-Control-Allow-Origin: *`, so this works from a browser. If that
changes, or your content security policy forbids it, pass a resolver as `jwks`,
such as jose's `createLocalJWKSet` over keys from your own backend.

Proofs use the `GQ256` JWT format of
[OpenPubkey](https://github.com/openpubkey/openpubkey), with two extra header
parameters: `pop_aud` and `pop_nonce`. Only tokens signed with `RS256` are
supported.

## Dependencies

- [`jose`](https://github.com/panva/jose) — key retrieval and signature verification (dynamically imported)
- [`@noble/curves`](https://github.com/paulmillr/noble-curves) — modular arithmetic for possession proofs (dynamically imported)
- [`@noble/hashes`](https://github.com/paulmillr/noble-hashes) — SHA-256 and SHAKE256 for possession proofs (dynamically imported)
- [`@jitaspace/esi-metadata`](https://www.npmjs.com/package/@jitaspace/esi-metadata) — the `ESIScope` union type used in the decoded token payload
