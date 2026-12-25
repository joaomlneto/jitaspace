/**
 * Guillou-Quisquater (GQ1) proofs over an RSA signature, byte-compatible with
 * OpenPubkey's `GQ256`.
 *
 * An RS256 signature `σ` satisfies `σ^e = EM (mod n)`, where `EM` is the padded
 * hash of the signed text and is public. The prover shows it knows such a `σ`
 * without revealing it: with `Q = σ⁻¹`, `Q^e · EM = 1 (mod n)`, so a response
 * `S = r · Q^R` lets the verifier recover `r^e = S^e · EM^R` for a random `r`
 * it never sees.
 *
 * Only the arithmetic and byte layout live here; nothing in this file knows
 * about JWTs or claims.
 *
 * `BigInt` arithmetic is not constant-time.
 *
 * Internal — not part of the package's public API.
 *
 * @see https://github.com/openpubkey/openpubkey/blob/main/gq/sign.go
 * @see https://github.com/openpubkey/openpubkey/blob/main/gq/verify.go
 */

/** The one public exponent supported; {@link GQ_ROUNDS} is derived from it. */
export const GQ_PUBLIC_EXPONENT = 65537n;

/**
 * Rounds per proof. A challenge must stay below the exponent, so each round
 * carries 16 bits and 16 rounds give the 256 bits `GQ256` promises.
 */
export const GQ_ROUNDS = 16;

const CHALLENGE_BYTES = 2;
const CHALLENGES_BYTES = GQ_ROUNDS * CHALLENGE_BYTES;

/** ASN.1 `DigestInfo` prefix for SHA-256 (RFC 8017 §9.2, note 1). */
const SHA256_DIGEST_INFO = Uint8Array.from([
  0x30, 0x31, 0x30, 0x0d, 0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04,
  0x02, 0x01, 0x05, 0x00, 0x04, 0x20,
]);

export function bytesToBigInt(bytes: Uint8Array): bigint {
  let hex = "0x0";
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, "0");
  }
  return BigInt(hex);
}

/** `I2OSP`: big-endian, left-padded with zeros to `length` bytes. */
export function bigIntToBytes(value: bigint, length: number): Uint8Array {
  const hex = value.toString(16).padStart(length * 2, "0");
  return Uint8Array.from({ length }, (_, i) =>
    Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16),
  );
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const result = new Uint8Array(
    parts.reduce((total, part) => total + part.length, 0),
  );
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

/** Bytes needed to hold `n`, the `k` of RFC 8017. */
export function modulusByteLength(n: bigint): number {
  return Math.ceil(n.toString(2).length / 8);
}

export function modPow(base: bigint, exponent: bigint, n: bigint): bigint {
  let result = 1n;
  let square = base % n;
  for (let bits = exponent; bits > 0n; bits >>= 1n) {
    if (bits & 1n) result = (result * square) % n;
    square = (square * square) % n;
  }
  return result;
}

/** Inverse of `value` modulo `n`, by the extended Euclidean algorithm. */
export function modInverse(value: bigint, n: bigint): bigint {
  let [remainder, nextRemainder] = [n, value % n];
  let [coefficient, nextCoefficient] = [0n, 1n];
  while (nextRemainder !== 0n) {
    const quotient = remainder / nextRemainder;
    [remainder, nextRemainder] = [
      nextRemainder,
      remainder - quotient * nextRemainder,
    ];
    [coefficient, nextCoefficient] = [
      nextCoefficient,
      coefficient - quotient * nextCoefficient,
    ];
  }
  // Only a multiple of one of the primes of `n` gets here, which nobody can
  // produce without factoring it. The message leaves the value out regardless.
  if (remainder !== 1n) throw new RangeError("Value has no modular inverse");
  return coefficient < 0n ? coefficient + n : coefficient;
}

/**
 * A uniform random integer in `[1, n)`.
 *
 * Rejection sampling rather than `% n`: reducing would favour small values, and
 * a bias in the per-round randomness leaks the signature over many proofs.
 */
export function randomBelow(n: bigint): bigint {
  const bytes = new Uint8Array(modulusByteLength(n));
  for (;;) {
    const candidate = bytesToBigInt(crypto.getRandomValues(bytes));
    if (candidate > 0n && candidate < n) return candidate;
  }
}

/** Fresh randomness for one {@link gqSign} call. Never use a result twice. */
export function gqRandomness(n: bigint): bigint[] {
  return Array.from({ length: GQ_ROUNDS }, () => randomBelow(n));
}

/** The PKCS#1 v1.5 SHA-256 encoding of `text` for modulus `n`, as an integer. */
async function encodeIdentity(text: string, n: bigint): Promise<bigint> {
  const { sha256 } = await import("@noble/hashes/sha2.js");
  const digestInfo = concatBytes(
    SHA256_DIGEST_INFO,
    sha256(new TextEncoder().encode(text)),
  );
  const paddingLength = modulusByteLength(n) - digestInfo.length - 3;
  return bytesToBigInt(
    concatBytes(
      Uint8Array.of(0x00, 0x01),
      new Uint8Array(paddingLength).fill(0xff),
      Uint8Array.of(0x00),
      digestInfo,
    ),
  );
}

/** `SHAKE256(W || message)`, the challenges for every round back to back. */
async function hashChallenges(
  commitments: bigint[],
  message: string,
  n: bigint,
): Promise<Uint8Array> {
  const { shake256 } = await import("@noble/hashes/sha3.js");
  const k = modulusByteLength(n);
  return shake256(
    concatBytes(
      ...commitments.map((commitment) => bigIntToBytes(commitment, k)),
      new TextEncoder().encode(message),
    ),
    { dkLen: CHALLENGES_BYTES },
  );
}

/** The challenge of round `index` (from 0): two bytes, big-endian. */
function challengeAt(challenges: Uint8Array, index: number): bigint {
  const start = index * CHALLENGE_BYTES;
  return bytesToBigInt(challenges.subarray(start, start + CHALLENGE_BYTES));
}

/** Whether `signature` is a valid RS256 signature of `identity` under `n`. */
export async function isRs256Signature(
  signature: Uint8Array,
  identity: string,
  n: bigint,
): Promise<boolean> {
  if (signature.length !== modulusByteLength(n)) return false;
  const sigma = bytesToBigInt(signature);
  if (sigma === 0n || sigma >= n) return false;
  return (
    modPow(sigma, GQ_PUBLIC_EXPONENT, n) === (await encodeIdentity(identity, n))
  );
}

/**
 * Prove knowledge of `signature`, binding the proof to `message`. Returns
 * `R || S_1 || … || S_16`.
 *
 * The caller must have checked the signature with {@link isRs256Signature}.
 *
 * `randomness` is an argument only so tests can pin it. Anything else must pass
 * a fresh {@link gqRandomness}: answering two different challenges with the
 * same value reveals the signature.
 */
export async function gqSign(params: {
  signature: Uint8Array;
  message: string;
  n: bigint;
  randomness: bigint[];
}): Promise<Uint8Array> {
  const { signature, message, n, randomness } = params;
  if (
    randomness.length !== GQ_ROUNDS ||
    randomness.some((r) => r <= 0n || r >= n)
  ) {
    throw new RangeError(`Expected ${GQ_ROUNDS} random values in [1, n)`);
  }

  // Invert a blinded value: the running time of the Euclidean algorithm depends
  // on its input, and must not depend on the signature.
  const blinding = randomBelow(n);
  const blinded = (bytesToBigInt(signature) * blinding) % n;
  const q = (blinding * modInverse(blinded, n)) % n;

  const commitments = randomness.map((r) => modPow(r, GQ_PUBLIC_EXPONENT, n));
  const challenges = await hashChallenges(commitments, message, n);
  const k = modulusByteLength(n);
  const responses = randomness.map((r, i) =>
    bigIntToBytes((r * modPow(q, challengeAt(challenges, i), n)) % n, k),
  );
  return concatBytes(challenges, ...responses);
}

/**
 * Whether `proof` shows knowledge of an RS256 signature of `identity` under
 * `n`, and was made for `message`.
 */
export async function gqVerify(params: {
  proof: Uint8Array;
  identity: string;
  message: string;
  n: bigint;
}): Promise<boolean> {
  const { proof, identity, message, n } = params;
  const k = modulusByteLength(n);
  if (proof.length !== CHALLENGES_BYTES + GQ_ROUNDS * k) return false;

  const challenges = proof.subarray(0, CHALLENGES_BYTES);
  const responses = Array.from({ length: GQ_ROUNDS }, (_, i) => {
    const start = CHALLENGES_BYTES + i * k;
    return bytesToBigInt(proof.subarray(start, start + k));
  });
  if (responses.some((s) => s === 0n || s >= n)) return false;

  const g = await encodeIdentity(identity, n);
  const commitments = responses.map(
    (s, i) =>
      (modPow(s, GQ_PUBLIC_EXPONENT, n) *
        modPow(g, challengeAt(challenges, i), n)) %
      n,
  );
  const expected = await hashChallenges(commitments, message, n);
  return expected.every((byte, i) => byte === challenges[i]);
}
