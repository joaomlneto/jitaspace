import type { JWTVerifyGetKey } from "jose";

/** EVE Online's published JWKS endpoint (from its SSO metadata). */
export const EVE_SSO_JWKS_URI = "https://login.eveonline.com/oauth/jwks";

let remoteJwks: JWTVerifyGetKey | undefined;

/**
 * The key resolver over {@link EVE_SSO_JWKS_URI}, shared by every verifier in
 * this package. `createRemoteJWKSet` caches fetched keys (and refreshes on an
 * unknown `kid`), so it is built once and reused across calls.
 *
 * Internal — not part of the package's public API.
 */
export async function getEveSsoJwks(): Promise<JWTVerifyGetKey> {
  const { createRemoteJWKSet } = await import("jose");
  remoteJwks ??= createRemoteJWKSet(new URL(EVE_SSO_JWKS_URI));
  return remoteJwks;
}
