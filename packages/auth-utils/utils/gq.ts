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
 * Only the protocol and its byte layout live here: the arithmetic is
 * `@noble/curves`' and the hashing `@noble/hashes`', and nothing in this file
 * knows about JWTs or claims.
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

/** The big-endian challenge of round `index` (from 0). */
function challengeAt(challenges: Uint8Array, index: number): Uint8Array {
  const start = index * CHALLENGE_BYTES;
  return challenges.subarray(start, start + CHALLENGE_BYTES);
}

/** Loaded on use: these ship ES modules only, and most callers never need them. */
async function loadLibraries() {
  const [modular, bytes, { sha256 }, { shake256 }] = await Promise.all([
    import("@noble/curves/abstract/modular.js"),
    import("@noble/curves/utils.js"),
    import("@noble/hashes/sha2.js"),
    import("@noble/hashes/sha3.js"),
  ]);
  return { ...modular, ...bytes, sha256, shake256 };
}

type Libraries = Awaited<ReturnType<typeof loadLibraries>>;

/**
 * A uniform random integer in `[1, n)`.
 *
 * Rejection sampling rather than `% n`: reducing would favour small values, and
 * a bias in the per-round randomness leaks the signature over many proofs.
 * Noble's `mapHashToField` reduces, which is why it is not used here.
 */
function randomBelow(lib: Libraries, n: bigint): bigint {
  const k = lib.getFieldBytesLength(n);
  for (;;) {
    const candidate = lib.bytesToNumberBE(lib.randomBytes(k));
    if (lib.inRange(candidate, 1n, n)) return candidate;
  }
}

/** Fresh randomness for one {@link gqSign} call. Never use a result twice. */
export async function gqRandomness(n: bigint): Promise<bigint[]> {
  const lib = await loadLibraries();
  return Array.from({ length: GQ_ROUNDS }, () => randomBelow(lib, n));
}

/** The PKCS#1 v1.5 SHA-256 encoding of `text` for a `k`-byte modulus. */
function encodeIdentity(lib: Libraries, text: string, k: number): bigint {
  const digestInfo = lib.concatBytes(
    SHA256_DIGEST_INFO,
    lib.sha256(new TextEncoder().encode(text)),
  );
  return lib.bytesToNumberBE(
    lib.concatBytes(
      Uint8Array.of(0x00, 0x01),
      new Uint8Array(k - digestInfo.length - 3).fill(0xff),
      Uint8Array.of(0x00),
      digestInfo,
    ),
  );
}

/** `SHAKE256(W || message)`, the challenges for every round back to back. */
function hashChallenges(
  lib: Libraries,
  commitments: bigint[],
  message: string,
  k: number,
): Uint8Array {
  return lib.shake256(
    lib.concatBytes(
      ...commitments.map((w) => lib.numberToBytesBE(w, k)),
      new TextEncoder().encode(message),
    ),
    { dkLen: CHALLENGES_BYTES },
  );
}

/**
 * Prove knowledge of `signature`, binding the proof to `message`. Returns
 * `R || S_1 || … || S_16`.
 *
 * The caller must have checked that `signature` is a valid RS256 signature
 * under `n`.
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
  const lib = await loadLibraries();
  const { bytesToNumberBE, inRange, invert, numberToBytesBE, pow } = lib;
  if (
    randomness.length !== GQ_ROUNDS ||
    !randomness.every((r) => inRange(r, 1n, n))
  ) {
    throw new RangeError(`Expected ${GQ_ROUNDS} random values in [1, n)`);
  }

  // Invert a blinded value: the running time of the Euclidean algorithm depends
  // on its input, and must not depend on the signature.
  const blinding = randomBelow(lib, n);
  const blinded = (bytesToNumberBE(signature) * blinding) % n;
  const q = (blinding * invert(blinded, n)) % n;

  const k = lib.getFieldBytesLength(n);
  const commitments = randomness.map((r) => pow(r, GQ_PUBLIC_EXPONENT, n));
  const challenges = hashChallenges(lib, commitments, message, k);
  const responses = randomness.map((r, i) =>
    numberToBytesBE(
      (r * pow(q, bytesToNumberBE(challengeAt(challenges, i)), n)) % n,
      k,
    ),
  );
  return lib.concatBytes(challenges, ...responses);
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
  const lib = await loadLibraries();
  const { bytesToNumberBE, inRange, pow } = lib;
  const k = lib.getFieldBytesLength(n);
  if (proof.length !== CHALLENGES_BYTES + GQ_ROUNDS * k) return false;

  const challenges = proof.subarray(0, CHALLENGES_BYTES);
  const responses = Array.from({ length: GQ_ROUNDS }, (_, i) => {
    const start = CHALLENGES_BYTES + i * k;
    return bytesToNumberBE(proof.subarray(start, start + k));
  });
  if (!responses.every((s) => inRange(s, 1n, n))) return false;

  const g = encodeIdentity(lib, identity, k);
  const commitments = responses.map(
    (s, i) =>
      (pow(s, GQ_PUBLIC_EXPONENT, n) *
        pow(g, bytesToNumberBE(challengeAt(challenges, i)), n)) %
      n,
  );
  return lib.equalBytes(
    hashChallenges(lib, commitments, message, k),
    challenges,
  );
}
