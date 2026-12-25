import type { JWK, JWTHeaderParameters, JWTVerifyGetKey } from "jose";

import type { EveSsoAccessTokenPayload } from "./getEveSsoAccessTokenPayload";
import { base64UrlToBytes } from "./base64";
import { getEveSsoJwks } from "./eveSsoJwks";
import { EveSsoPossessionProofError } from "./EveSsoPossessionProofError";
import { GQ_PUBLIC_EXPONENT, gqRandomness, gqSign, gqVerify } from "./gq";
import { scopeList } from "./scopeList";
import { EVE_SSO_AUDIENCE, EVE_SSO_ISSUERS } from "./verifyEveSsoAccessToken";

/** Longest proof accepted, so an oversized one is refused before any work. */
const MAX_PROOF_LENGTH = 32_768;

const MIN_MODULUS_BITS = 2048;
const MAX_MODULUS_BITS = 4096;

const PROOF_HEADER_MEMBERS = ["alg", "typ", "kid", "pop_aud", "pop_nonce"];

type JsonObject = Record<string, unknown>;

/** One of a JWT's three segments, as sent and decoded. */
interface Segment {
  encoded: string;
  bytes: Uint8Array;
}

function malformed(message: string): EveSsoPossessionProofError {
  return new EveSsoPossessionProofError(message, { code: "malformed" });
}

/** Typed `unknown`: these guard JavaScript callers, whom the types do not. */
function assertNonEmptyString(value: unknown, name: string): void {
  if (typeof value !== "string" || value === "") {
    throw new TypeError(`"${name}" must be a non-empty string`);
  }
}

async function splitCompactJwt(
  jwt: unknown,
  what: "Token" | "Proof",
): Promise<[Segment, Segment, Segment]> {
  const parts = typeof jwt === "string" ? jwt.split(".") : [];
  // Counted before decoding: a verifier may be sent thousands of dots.
  if (parts.length === 3) {
    const segments = await Promise.all(
      parts.map(async (encoded) => ({
        encoded,
        bytes: await base64UrlToBytes(encoded),
      })),
    );
    if (
      segments.every((segment): segment is Segment => segment.bytes !== null)
    ) {
      return segments as [Segment, Segment, Segment];
    }
  }
  throw malformed(`${what} is not three base64url segments`);
}

function parseJsonObject(bytes: Uint8Array | null): JsonObject | null {
  if (bytes === null) return null;
  try {
    const value: unknown = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    );
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as JsonObject)
      : null;
  } catch {
    return null;
  }
}

/** Parse the header EVE signed, and check the proof can be built on it. */
function parseTokenHeader(bytes: Uint8Array | null): JWTHeaderParameters {
  const header = parseJsonObject(bytes);
  if (header === null) {
    throw malformed("Token header is not a JSON object");
  }
  // `crit` lists extensions a verifier must understand; none are understood.
  if (Object.hasOwn(header, "crit")) {
    throw malformed('Token header has an unsupported "crit" member');
  }
  if (header.alg !== "RS256") {
    throw new EveSsoPossessionProofError("Token is not signed with RS256", {
      code: "unsupported_algorithm",
    });
  }
  return header as JWTHeaderParameters;
}

function unsupportedKey(message: string): EveSsoPossessionProofError {
  return new EveSsoPossessionProofError(message, { code: "unsupported_key" });
}

/** The bigint a JWK member holds, or `null` when it is missing or invalid. */
async function jwkInteger(value: unknown): Promise<bigint | null> {
  const { bytesToNumberBE } = await import("@noble/curves/utils.js");
  const bytes =
    typeof value === "string" ? await base64UrlToBytes(value) : null;
  return bytes && bytesToNumberBE(bytes);
}

/** Typed `unknown` because a resolver written in JavaScript may return anything. */
function isJwk(key: unknown): key is JWK {
  return typeof key === "object" && key !== null && "kty" in key;
}

/** Read a resolved key as a JWK, whichever form the resolver returned it in. */
async function toJwk(key: Awaited<ReturnType<JWTVerifyGetKey>>): Promise<JWK> {
  if (isJwk(key)) return key;

  const { exportJWK } = await import("jose");
  try {
    return await exportJWK(key);
  } catch {
    throw unsupportedKey("The signing key cannot be read");
  }
}

/** Resolve the RSA modulus of the key that signed the original token. */
async function resolveModulus(
  jwks: JWTVerifyGetKey | undefined,
  header: JWTHeaderParameters,
  encodedHeader: string,
  encodedPayload: string,
): Promise<bigint> {
  const getKey = jwks ?? (await getEveSsoJwks());
  // Not wrapped: a network failure or an unknown `kid` has to reach the caller
  // as the resolver threw it. The resolver is never handed the signature —
  // choosing a key does not take it, and it is the secret being proven.
  const key = await getKey(header, {
    protected: encodedHeader,
    payload: encodedPayload,
    signature: "",
  });

  const jwk = await toJwk(key);
  if (jwk.kty !== "RSA") {
    throw unsupportedKey("The signing key is not an RSA key");
  }
  // The number of rounds is only right for this exponent.
  if ((await jwkInteger(jwk.e)) !== GQ_PUBLIC_EXPONENT) {
    throw unsupportedKey("The signing key's public exponent is not 65537");
  }
  const { bitLen } = await import("@noble/curves/utils.js");
  const n = await jwkInteger(jwk.n);
  const bits = n === null ? 0 : bitLen(n);
  if (n === null || bits < MIN_MODULUS_BITS || bits > MAX_MODULUS_BITS) {
    throw unsupportedKey(
      `The signing key is not ${MIN_MODULUS_BITS} to ${MAX_MODULUS_BITS} bits`,
    );
  }
  return n;
}

/** Nothing can be proven about a token whose own signature is not valid. */
async function assertSignature(token: string, n: bigint): Promise<void> {
  const { base64url, compactVerify, errors } = await import("jose");
  const { numberToVarBytesBE } = await import("@noble/curves/utils.js");
  // Written afresh rather than passed on: browsers refuse a JWK whose numbers
  // start with a zero byte, which some libraries produce.
  const jwk: JWK = {
    kty: "RSA",
    n: base64url.encode(numberToVarBytesBE(n)),
    e: base64url.encode(numberToVarBytesBE(GQ_PUBLIC_EXPONENT)),
  };
  try {
    await compactVerify(token, jwk, { algorithms: ["RS256"] });
  } catch (error) {
    if (error instanceof errors.JWSSignatureVerificationFailed) {
      throw new EveSsoPossessionProofError("Token signature is not valid", {
        code: "invalid_token",
      });
    }
    // Such as a page without Web Crypto. Not the token's fault, so not hidden.
    throw error;
  }
}

function assertClaims(payload: JsonObject, clientId: string): void {
  const reject = (
    claim: NonNullable<EveSsoPossessionProofError["claim"]>,
  ): never => {
    throw new EveSsoPossessionProofError(`Unacceptable "${claim}" claim`, {
      code: "claim_invalid",
      claim,
    });
  };
  const { iss, aud, azp, exp, nbf } = payload;
  const now = Date.now() / 1000;

  if (typeof iss !== "string" || !EVE_SSO_ISSUERS.includes(iss)) reject("iss");
  if (
    aud !== EVE_SSO_AUDIENCE &&
    !(Array.isArray(aud) && aud.includes(EVE_SSO_AUDIENCE))
  ) {
    reject("aud");
  }
  if (azp !== clientId) reject("azp");
  if (typeof exp !== "number" || exp <= now) reject("exp");
  if (nbf !== undefined && (typeof nbf !== "number" || nbf > now)) {
    reject("nbf");
  }
}

/**
 * Create a proof that the caller holds a valid EVE SSO access token, without
 * revealing the token.
 *
 * The result is the token with its RSA signature replaced by a zero-knowledge
 * proof of knowing that signature. Whoever receives it can read the token's
 * claims, but has nothing ESI would accept. Send it *instead of* the token,
 * never alongside it.
 *
 * Runs in a browser. The token's claims are not checked here — an expired token
 * yields a proof that {@link verifyEveSsoPossessionProof} rejects — but its
 * signature is, since nothing can be proven about an invalid one.
 *
 * Do not offer this as a service that creates proofs on request: `BigInt`
 * arithmetic is not constant-time, and precise timings could leak the token.
 *
 * @throws {EveSsoPossessionProofError} if the token cannot be proven.
 * @throws {TypeError} if `audience` or `nonce` is missing or empty.
 * @throws whatever the key resolver throws, unchanged.
 */
export async function createEveSsoPossessionProof(
  token: string,
  options: {
    /**
     * Identifies the verifier, e.g. "https://example.com". Take it from what
     * you know about who you are talking to, never from the challenge message:
     * otherwise a malicious site can have you make a proof for another one.
     */
    audience: string;
    /** Single-use challenge issued by the verifier. */
    nonce: string;
    /** Override the key resolver. Defaults to EVE's remote JWKS. */
    jwks?: JWTVerifyGetKey;
  },
): Promise<string> {
  const { audience, nonce, jwks } = options;
  assertNonEmptyString(audience, "audience");
  assertNonEmptyString(nonce, "nonce");

  const [header, payload, signature] = await splitCompactJwt(token, "Token");
  const n = await resolveModulus(
    jwks,
    parseTokenHeader(header.bytes),
    header.encoded,
    payload.encoded,
  );
  await assertSignature(token, n);

  const { base64url } = await import("jose");
  const proofHeader = base64url.encode(
    JSON.stringify({
      alg: "GQ256",
      typ: "JWT",
      // OpenPubkey's format: the whole original header, not its key id.
      kid: header.encoded,
      pop_aud: audience,
      pop_nonce: nonce,
    }),
  );
  const message = `${proofHeader}.${payload.encoded}`;
  const proof = await gqSign({
    signature: signature.bytes,
    message,
    n,
    randomness: await gqRandomness(n),
  });
  return `${message}.${base64url.encode(proof)}`;
}

/**
 * Verify a proof made by {@link createEveSsoPossessionProof} and return the
 * claims of the token behind it. Throws on every failure.
 *
 * Success means that whoever made the proof held a valid access token EVE
 * issued to `clientId`, and made the proof for this `audience` and `nonce`. It
 * does **not** mean they own the character: any application or server that has
 * held the token can make one, so `clientId` must name an application you trust.
 *
 * **Replay cannot be detected here.** The nonce must be unpredictable (at least
 * 128 random bits), tied to the login attempt, short-lived, and consumed when
 * used. Nor is revocation visible: a revoked token still proves until its `exp`.
 *
 * @throws {EveSsoPossessionProofError} if the proof is not acceptable.
 * @throws {TypeError} if `audience`, `nonce` or `clientId` is missing or empty.
 * @throws whatever the key resolver throws, unchanged, so it can be retried.
 */
export async function verifyEveSsoPossessionProof(
  proof: string,
  options: {
    /** The verifier's own identifier, from its own config. */
    audience: string;
    /** The challenge the verifier issued for this attempt. */
    nonce: string;
    /** The EVE application the token must have been issued to. Required. */
    clientId: string;
    /** Override the key resolver. Defaults to EVE's remote JWKS. */
    jwks?: JWTVerifyGetKey;
  },
): Promise<EveSsoAccessTokenPayload> {
  const { audience, nonce, clientId, jwks } = options;
  assertNonEmptyString(audience, "audience");
  assertNonEmptyString(nonce, "nonce");
  assertNonEmptyString(clientId, "clientId");

  // Cheap checks first, key fetch and arithmetic last. Until the arithmetic
  // passes every claim is attacker-controlled, so none may leave this function.
  if (typeof proof === "string" && proof.length > MAX_PROOF_LENGTH) {
    throw malformed("Proof is too long");
  }
  const [proofHeader, payload, signature] = await splitCompactJwt(
    proof,
    "Proof",
  );

  const header = parseJsonObject(proofHeader.bytes);
  if (header === null) {
    throw malformed("Proof header is not a JSON object");
  }
  if (header.alg !== "GQ256") {
    throw new EveSsoPossessionProofError("Proof is not signed with GQ256", {
      code: "unsupported_algorithm",
    });
  }
  const { typ, kid, pop_aud: proofAudience, pop_nonce: proofNonce } = header;
  if (
    Object.keys(header).length !== PROOF_HEADER_MEMBERS.length ||
    !PROOF_HEADER_MEMBERS.every((name) => typeof header[name] === "string") ||
    typeof kid !== "string" ||
    typ !== "JWT"
  ) {
    throw malformed("Proof header does not have the expected members");
  }
  const tokenHeader = parseTokenHeader(await base64UrlToBytes(kid));

  if (proofAudience !== audience) {
    throw new EveSsoPossessionProofError(
      "Proof was made for another audience",
      { code: "audience_mismatch" },
    );
  }
  if (proofNonce !== nonce) {
    throw new EveSsoPossessionProofError("Proof was made for another nonce", {
      code: "nonce_mismatch",
    });
  }

  const claims = parseJsonObject(payload.bytes);
  if (claims === null) {
    throw malformed("Proof payload is not a JSON object");
  }
  assertClaims(claims, clientId);

  const n = await resolveModulus(jwks, tokenHeader, kid, payload.encoded);
  const valid = await gqVerify({
    proof: signature.bytes,
    identity: `${kid}.${payload.encoded}`,
    message: `${proofHeader.encoded}.${payload.encoded}`,
    n,
  });
  if (!valid) {
    throw new EveSsoPossessionProofError("Proof is not valid", {
      code: "invalid_proof",
    });
  }

  return {
    ...(claims as unknown as EveSsoAccessTokenPayload),
    scp: scopeList(claims.scp),
  };
}
