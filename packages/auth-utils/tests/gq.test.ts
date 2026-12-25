import { sha256 } from "@noble/hashes/sha2.js";
import { shake256 } from "@noble/hashes/sha3.js";
import { bytesToHex } from "@noble/hashes/utils.js";

import {
  bigIntToBytes,
  bytesToBigInt,
  gqRandomness,
  gqSign,
  gqVerify,
  isRs256Signature,
  modInverse,
  modPow,
  modulusByteLength,
  randomBelow,
} from "../utils/gq";
import {
  decode,
  VECTOR_N as n,
  VECTOR,
  VECTOR_RANDOMNESS,
} from "./possessionProofVector";

const K = 256;
const [header = "", payload = "", signaturePart = ""] = VECTOR.token.split(".");
const identity = `${header}.${payload}`;
const signature = decode(signaturePart);
const message = "a message";

const sign = (randomness = VECTOR_RANDOMNESS, text = message) =>
  gqSign({ signature, message: text, n, randomness });
const verify = (proof: Uint8Array, text = message) =>
  gqVerify({ proof, identity, message: text, n });

/** Replace response `index` of a proof. */
const withResponse = (proof: Uint8Array, index: number, value: bigint) => {
  const copy = proof.slice();
  copy.set(bigIntToBytes(value, K), 32 + index * K);
  return copy;
};
const responseOf = (proof: Uint8Array, index: number) =>
  bytesToBigInt(proof.subarray(32 + index * K, 32 + (index + 1) * K));

describe("byte and integer conversion", () => {
  it("round-trips, keeping leading zeros", () => {
    const bytes = Uint8Array.of(0, 0, 1, 255);
    expect(bytesToBigInt(bytes)).toBe(511n);
    expect(Array.from(bigIntToBytes(511n, 4))).toEqual([0, 0, 1, 255]);
  });

  it("reads no bytes as zero", () => {
    expect(bytesToBigInt(new Uint8Array())).toBe(0n);
  });

  it("measures a modulus in whole bytes", () => {
    expect(modulusByteLength(n)).toBe(K);
    expect(modulusByteLength(255n)).toBe(1);
    expect(modulusByteLength(256n)).toBe(2);
  });
});

describe("modular arithmetic", () => {
  it("raises to a power", () => {
    expect(modPow(4n, 13n, 497n)).toBe(445n);
    expect(modPow(5n, 0n, 7n)).toBe(1n);
  });

  it("inverts, always returning a value in [1, n)", () => {
    for (let value = 1n; value < 101n; value++) {
      const inverse = modInverse(value, 101n);
      expect(inverse > 0n && inverse < 101n).toBe(true);
      expect((value * inverse) % 101n).toBe(1n);
    }
  });

  it("refuses a value without an inverse, without quoting it", () => {
    expect(() => modInverse(35n, 77n)).toThrow(RangeError);
    expect(() => modInverse(35n, 77n)).toThrow(/^\D*$/);
  });
});

describe("randomBelow", () => {
  it("draws again on 0 and on values of at least n", () => {
    const draws = [0n, n, n + 1n, (1n << 2048n) - 1n, n - 1n];
    const spy = jest
      .spyOn(crypto, "getRandomValues")
      .mockImplementation((array) => {
        (array as Uint8Array).set(bigIntToBytes(draws.shift() ?? 0n, K));
        return array;
      });

    expect(randomBelow(n)).toBe(n - 1n);
    expect(spy).toHaveBeenCalledTimes(5);
  });

  it("accepts 1, the smallest allowed value", () => {
    jest.spyOn(crypto, "getRandomValues").mockImplementation((array) => {
      (array as Uint8Array).set(bigIntToBytes(1n, K));
      return array;
    });
    expect(randomBelow(n)).toBe(1n);
  });

  it("gives every round its own value", () => {
    const values = gqRandomness(n);
    expect(values).toHaveLength(16);
    expect(new Set(values).size).toBe(16);
  });
});

describe("isRs256Signature", () => {
  it("accepts a valid signature", async () => {
    await expect(isRs256Signature(signature, identity, n)).resolves.toBe(true);
  });

  it("rejects a signature of other text", async () => {
    await expect(isRs256Signature(signature, "other", n)).resolves.toBe(false);
  });

  // Neither changes the value modulo n, so the arithmetic alone accepts both.
  it("rejects a signature with a leading zero byte", async () => {
    const padded = Uint8Array.of(0, ...signature);
    await expect(isRs256Signature(padded, identity, n)).resolves.toBe(false);
  });

  it("rejects a signature with n added", async () => {
    const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
    const limit = 1n << 1024n;
    // A modulus well below the limit leaves room to add it to many signatures.
    let pair: CryptoKeyPair;
    let small: bigint;
    do {
      pair = await crypto.subtle.generateKey(
        {
          ...algorithm,
          modulusLength: 1024,
          publicExponent: Uint8Array.of(1, 0, 1),
        },
        true,
        ["sign", "verify"],
      );
      const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
      small = bytesToBigInt(decode(jwk.n ?? ""));
    } while (small > (limit * 9n) / 10n);

    for (let i = 0; ; i++) {
      const text = `text ${i}`;
      const valid = new Uint8Array(
        await crypto.subtle.sign(
          algorithm,
          pair.privateKey,
          new TextEncoder().encode(text),
        ),
      );
      const shifted = bytesToBigInt(valid) + small;
      if (shifted >= limit) continue;

      await expect(isRs256Signature(valid, text, small)).resolves.toBe(true);
      await expect(
        isRs256Signature(bigIntToBytes(shifted, 128), text, small),
      ).resolves.toBe(false);
      return;
    }
  });

  it("rejects zero", async () => {
    await expect(
      isRs256Signature(new Uint8Array(K), identity, n),
    ).resolves.toBe(false);
  });
});

describe("gqSign and gqVerify", () => {
  it("matches the fixed vector", async () => {
    const proofHeader =
      "eyJhbGciOiJHUTI1NiIsInR5cCI6IkpXVCIsImtpZCI6ImV5SmhiR2NpT2lKU1V6STFOaUlzSW10cFpDSTZJblJsYzNRdGEyVjVJaXdpZEhsd0lqb2lTbGRVSW4wIiwicG9wX2F1ZCI6Imh0dHBzOi8vdmVyaWZpZXIuZXhhbXBsZSIsInBvcF9ub25jZSI6InRlc3Qtbm9uY2UifQ";
    const proof = await sign(VECTOR_RANDOMNESS, `${proofHeader}.${payload}`);

    const w = VECTOR_RANDOMNESS.flatMap((r) => [
      ...bigIntToBytes(modPow(r, 65537n, n), K),
    ]);
    expect(bytesToHex(sha256(Uint8Array.from(w)))).toBe(VECTOR.sha256OfW);
    expect(bytesToHex(proof.subarray(0, 32))).toBe(VECTOR.r);
    expect(proof).toHaveLength(4128);
  });

  it("accepts its own proof, for that message only", async () => {
    const proof = await sign(gqRandomness(n));
    await expect(verify(proof)).resolves.toBe(true);
    await expect(verify(proof, "another message")).resolves.toBe(false);
  });

  it("rejects a proof for another identity", async () => {
    const proof = await sign();
    await expect(
      gqVerify({ proof, identity: "other", message, n }),
    ).resolves.toBe(false);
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

  it.each([
    ["too few values", VECTOR_RANDOMNESS.slice(1)],
    ["a zero", [0n, ...VECTOR_RANDOMNESS.slice(1)]],
    ["n itself", [n, ...VECTOR_RANDOMNESS.slice(1)]],
  ])("refuses to sign with %s", async (_, randomness) => {
    await expect(sign(randomness)).rejects.toThrow(RangeError);
  });
});
