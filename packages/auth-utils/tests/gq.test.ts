import { invert, pow } from "@noble/curves/abstract/modular.js";
import { bytesToNumberBE, numberToBytesBE } from "@noble/curves/utils.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { shake256 } from "@noble/hashes/sha3.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { base64url } from "jose";

import { gqRandomness, gqSign, gqVerify } from "../utils/gq";
import {
  VECTOR_N as n,
  VECTOR,
  VECTOR_RANDOMNESS,
} from "./possessionProofVector";

const K = 256;
const [header = "", payload = "", signaturePart = ""] = VECTOR.token.split(".");
const identity = `${header}.${payload}`;
const signature = base64url.decode(signaturePart);
const message = "a message";

const sign = (randomness = VECTOR_RANDOMNESS, text = message) =>
  gqSign({ signature, message: text, n, randomness });
const verify = (proof: Uint8Array, text = message) =>
  gqVerify({ proof, identity, message: text, n });

/** Replace response `index` of a proof. */
const withResponse = (proof: Uint8Array, index: number, value: bigint) => {
  const copy = proof.slice();
  copy.set(numberToBytesBE(value, K), 32 + index * K);
  return copy;
};
const responseOf = (proof: Uint8Array, index: number) =>
  bytesToNumberBE(proof.subarray(32 + index * K, 32 + (index + 1) * K));

describe("gqRandomness", () => {
  /** Make the platform draw `draws` in turn, and then 2 for ever. */
  const mockDraws = (...draws: bigint[]) =>
    jest.spyOn(crypto, "getRandomValues").mockImplementation((array) => {
      (array as Uint8Array).set(numberToBytesBE(draws.shift() ?? 2n, K));
      return array;
    });

  it("draws again on 0 and on values of at least n", async () => {
    const spy = mockDraws(0n, n, n + 1n, (1n << 2048n) - 1n, n - 1n);
    const values = await gqRandomness(n);
    expect(values).toEqual([n - 1n, ...Array<bigint>(15).fill(2n)]);
    expect(spy).toHaveBeenCalledTimes(20);
  });

  it("accepts 1, the smallest allowed value", async () => {
    mockDraws(1n);
    expect((await gqRandomness(n))[0]).toBe(1n);
  });

  // Too few would still give valid proofs, but ones that leak the signature.
  it.each([2048, 2049, 3072, 4096])(
    "draws enough bytes for a %i-bit modulus",
    async (bits) => {
      const spy = jest.spyOn(crypto, "getRandomValues");
      await gqRandomness((1n << BigInt(bits)) - 1n);
      const lengths = spy.mock.calls.map(([array]) => array.byteLength);
      expect(new Set(lengths)).toEqual(new Set([Math.ceil(bits / 8)]));
    },
  );

  it("gives every round its own value", async () => {
    const values = await gqRandomness(n);
    expect(values).toHaveLength(16);
    expect(new Set(values).size).toBe(16);
  });
});

describe("gqSign and gqVerify", () => {
  it("matches the fixed vector", async () => {
    const proofHeader =
      "eyJhbGciOiJHUTI1NiIsInR5cCI6IkpXVCIsImtpZCI6ImV5SmhiR2NpT2lKU1V6STFOaUlzSW10cFpDSTZJblJsYzNRdGEyVjVJaXdpZEhsd0lqb2lTbGRVSW4wIiwicG9wX2F1ZCI6Imh0dHBzOi8vdmVyaWZpZXIuZXhhbXBsZSIsInBvcF9ub25jZSI6InRlc3Qtbm9uY2UifQ";
    const proof = await sign(VECTOR_RANDOMNESS, `${proofHeader}.${payload}`);

    const w = VECTOR_RANDOMNESS.flatMap((r) => [
      ...numberToBytesBE(pow(r, 65537n, n), K),
    ]);
    expect(bytesToHex(sha256(Uint8Array.from(w)))).toBe(VECTOR.sha256OfW);
    expect(bytesToHex(proof.subarray(0, 32))).toBe(VECTOR.r);
    expect(proof).toHaveLength(4128);
  });

  it("accepts its own proof, for that message only", async () => {
    const proof = await sign(await gqRandomness(n));
    await expect(verify(proof)).resolves.toBe(true);
    await expect(verify(proof, "another message")).resolves.toBe(false);
  });

  it("rejects a proof for another identity", async () => {
    const proof = await sign();
    await expect(
      gqVerify({ proof, identity: "other", message, n }),
    ).resolves.toBe(false);
  });

  // Whoever knows the signature can answer any challenge, and so make a proof
  // that is right but for one byte of the hash. Each byte left out of the
  // comparison makes forging a proof without a token 256 times easier.
  it("compares every byte of the challenges", async () => {
    const proof = await sign();
    const q = invert(bytesToNumberBE(signature), n);
    const answer = (challenges: Uint8Array, round: number) => {
      const challenge = challenges.subarray(2 * round, 2 * round + 2);
      const r = VECTOR_RANDOMNESS[round] ?? 0n;
      return (r * pow(q, bytesToNumberBE(challenge), n)) % n;
    };

    for (let i = 0; i < 32; i++) {
      const round = Math.floor(i / 2);
      expect(answer(proof, round)).toBe(responseOf(proof, round));

      const altered = proof.slice();
      altered.set([(proof[i] ?? 0) ^ 1], i);
      await expect(
        verify(withResponse(altered, round, answer(altered, round))),
      ).resolves.toBe(false);
    }
  });

  it("rejects a proof of the wrong length", async () => {
    const proof = await sign();
    await expect(verify(proof.subarray(0, -1))).resolves.toBe(false);
    await expect(verify(Uint8Array.of(...proof, 0))).resolves.toBe(false);
    await expect(verify(new Uint8Array())).resolves.toBe(false);
  });

  // With every response 0 modulo n, every commitment is 0 whatever the
  // challenge, so anyone could compute matching challenges without a token.
  // Only the range check stands in the way.
  it.each([
    ["0", 0n],
    ["n", n],
  ])("rejects a forgery whose responses are all %s", async (_, response) => {
    const challenges = shake256(
      Uint8Array.of(
        ...new Uint8Array(16 * K),
        ...new TextEncoder().encode(message),
      ),
      { dkLen: 32 },
    );
    let forgery = Uint8Array.of(...challenges, ...new Uint8Array(16 * K));
    for (let i = 0; i < 16; i++) forgery = withResponse(forgery, i, response);
    await expect(verify(forgery)).resolves.toBe(false);
  });

  it.each([0, 15])("rejects a single response of 0 or n (%i)", async (i) => {
    const proof = await sign();
    await expect(verify(withResponse(proof, i, 0n))).resolves.toBe(false);
    await expect(verify(withResponse(proof, i, n))).resolves.toBe(false);
  });

  // Same value modulo n, so the arithmetic alone would accept it and one proof
  // would have several valid spellings.
  it("rejects a response with n added", async () => {
    for (let attempt = 0; attempt < 200; attempt++) {
      const text = `${message} ${attempt}`;
      const proof = await sign(VECTOR_RANDOMNESS, text);
      const index = Array.from({ length: 16 }, (_, i) => i).find(
        (i) => responseOf(proof, i) + n < 1n << 2048n,
      );
      if (index === undefined) continue;

      const shifted = responseOf(proof, index) + n;
      await expect(verify(proof, text)).resolves.toBe(true);
      await expect(
        verify(withResponse(proof, index, shifted), text),
      ).resolves.toBe(false);
      return;
    }
    throw new Error("No response was small enough to have n added");
  });

  // Blinding cannot affect a proof. But 3 has no inverse modulo 15, so a failure
  // shows that the value inverted is the blinded one, not the signature itself.
  it("inverts a blinded signature", async () => {
    const signWithBlinding = (blinding: number) => {
      jest.spyOn(crypto, "getRandomValues").mockImplementation((array) => {
        const bytes = array as Uint8Array;
        bytes.set([blinding], bytes.length - 1);
        return array;
      });
      return gqSign({
        signature: Uint8Array.of(2),
        message,
        n: 15n,
        randomness: Array<bigint>(16).fill(1n),
      });
    };
    await expect(signWithBlinding(2)).resolves.toHaveLength(32 + 16);
    await expect(signWithBlinding(3)).rejects.toThrow("invert");
  });

  it.each([
    ["too few values", VECTOR_RANDOMNESS.slice(1)],
    ["a zero", [0n, ...VECTOR_RANDOMNESS.slice(1)]],
    ["n itself", [n, ...VECTOR_RANDOMNESS.slice(1)]],
  ])("refuses to sign with %s", async (_, randomness) => {
    await expect(sign(randomness)).rejects.toThrow(RangeError);
  });
});
