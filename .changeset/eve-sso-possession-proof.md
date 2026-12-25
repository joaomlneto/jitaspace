---
"@jitaspace/auth-utils": minor
---

feat(auth-utils): prove possession of an EVE SSO token without revealing it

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
