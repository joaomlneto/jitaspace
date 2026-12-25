import { createPublicKey } from "node:crypto";
import type { JWK, JWTVerifyGetKey } from "jose";
import type { JsonWebKey } from "node:crypto";
import { bytesToNumberBE, numberToBytesBE } from "@noble/curves/utils.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import {
  base64url,
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  importJWK,
  SignJWT,
} from "jose";

import type { EveSsoPossessionProofErrorCode } from "../index";
import * as publicApi from "../index";
import {
  createEveSsoPossessionProof,
  EVE_SSO_AUDIENCE,
  EveSsoPossessionProofError,
  getEveSsoAccessTokenPayload,
  verifyEveSsoAccessToken,
  verifyEveSsoPossessionProof,
} from "../index";
import { gqRandomness, gqSign } from "../utils/gq";
import {
  VECTOR,
  VECTOR_N,
  VECTOR_RANDOMNESS,
  vectorJwks,
} from "./possessionProofVector";

const KID = "test-eve-key";
const CLIENT_ID = "our-client-id";
const AUDIENCE = "https://verifier.example";
const NONCE = "nonce-1";

let signingKey: CryptoKey;
let publicKey: CryptoKey;
let publicJwk: JWK;
let jwks: JWTVerifyGetKey;
let modulus: bigint;
let foreignKey: CryptoKey;
let foreignJwks: JWTVerifyGetKey; // another key, published under the same `kid`
let token: string;
let proof: string;

const jwksOf = async (key: CryptoKey) =>
  createLocalJWKSet({
    keys: [{ ...(await exportJWK(key)), kid: KID, alg: "RS256", use: "sig" }],
  });

beforeAll(async () => {
  const [pair, foreign] = await Promise.all([
    generateKeyPair("RS256", { extractable: true }),
    generateKeyPair("RS256", { extractable: true }),
  ]);
  signingKey = pair.privateKey;
  publicKey = pair.publicKey;
  publicJwk = await exportJWK(publicKey);
  modulus = bytesToNumberBE(base64url.decode(publicJwk.n ?? ""));
  jwks = await jwksOf(publicKey);
  foreignKey = foreign.privateKey;
  foreignJwks = await jwksOf(foreign.publicKey);

  token = await mintToken();
  proof = await createProof(token);
});

const nowInSeconds = () => Math.floor(Date.now() / 1000);

const validClaims = () => ({
  sub: "CHARACTER:EVE:123",
  name: "Test Pilot ✨",
  azp: CLIENT_ID,
  scp: ["publicData", "esi-mail.read_mail.v1"],
  iss: "https://login.eveonline.com",
  aud: [CLIENT_ID, EVE_SSO_AUDIENCE],
  exp: nowInSeconds() + 1200,
});

/** `undefined` leaves a claim or header member out. */
const mintToken = (
  claims: Record<string, unknown> = {},
  { key = signingKey, header = {} }: { key?: CryptoKey; header?: object } = {},
) =>
  new SignJWT({ ...validClaims(), ...claims })
    .setProtectedHeader({ alg: "RS256", kid: KID, typ: "JWT", ...header })
    .sign(key);

const createProof = (
  from: string,
  options: Partial<Parameters<typeof createEveSsoPossessionProof>[1]> = {},
) =>
  createEveSsoPossessionProof(from, {
    audience: AUDIENCE,
    nonce: NONCE,
    jwks,
    ...options,
  });

const verifyProof = (
  value: string,
  options: Partial<Parameters<typeof verifyEveSsoPossessionProof>[1]> = {},
) =>
  verifyEveSsoPossessionProof(value, {
    audience: AUDIENCE,
    nonce: NONCE,
    clientId: CLIENT_ID,
    jwks,
    ...options,
  });

const encodeText = (text: string) => base64url.encode(text);
const encodeJson = (value: unknown) => encodeText(JSON.stringify(value));

const splitJwt = (jwt: string) => jwt.split(".") as [string, string, string];

/** The members a well-formed proof header has for `from`. */
const proofHeaderFor = (from: string) => ({
  alg: "GQ256",
  typ: "JWT",
  kid: splitJwt(from)[0],
  pop_aud: AUDIENCE,
  pop_nonce: NONCE,
});

/**
 * Prove possession of `from` under any proof header. The arithmetic is right,
 * so a rejection can only come from the check a test is about.
 */
const proveWithHeader = async (from: string, encodedHeader: string) => {
  const [, payload, signature] = splitJwt(from);
  const message = `${encodedHeader}.${payload}`;
  const bytes = await gqSign({
    signature: base64url.decode(signature),
    message,
    n: modulus,
    randomness: await gqRandomness(modulus),
  });
  return `${message}.${base64url.encode(bytes)}`;
};

const expectCode = async (
  attempt: Promise<unknown>,
  code: EveSsoPossessionProofErrorCode,
  claim?: string,
) => {
  const error: unknown = await attempt.then(
    () => new Error("Expected a rejection"),
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(EveSsoPossessionProofError);
  expect(error).toMatchObject({ name: "EveSsoPossessionProofError", code });
  expect((error as EveSsoPossessionProofError).claim).toBe(claim);
};

describe("fixed vector", () => {
  const options = {
    audience: VECTOR.audience,
    nonce: VECTOR.nonce,
    jwks: vectorJwks,
  };

  // The first 16 draws are the rounds' randomness. The one after them blinds an
  // inversion: it cannot affect the result, so only the count shows it is there.
  it("is reproduced byte for byte by the public function", async () => {
    const draws = [...VECTOR_RANDOMNESS, 12345n];
    const spy = jest
      .spyOn(crypto, "getRandomValues")
      .mockImplementation((array) => {
        (array as Uint8Array).set(numberToBytesBE(draws.shift() ?? 0n, 256));
        return array;
      });

    const result = await createEveSsoPossessionProof(VECTOR.token, options);
    expect(spy).toHaveBeenCalledTimes(17);
    expect(result).toHaveLength(VECTOR.proofLength);
    expect(bytesToHex(sha256(new TextEncoder().encode(result)))).toBe(
      VECTOR.sha256OfProof,
    );
    await expect(
      verifyEveSsoPossessionProof(result, {
        ...options,
        clientId: VECTOR.clientId,
      }),
    ).resolves.toMatchObject({ name: "Test Pilot", scp: ["publicData"] });
  });

  it("has a 2048-bit key", () => {
    expect(VECTOR_N.toString(2)).toHaveLength(2048);
  });
});

describe("createEveSsoPossessionProof", () => {
  it("creates a proof that verifies to the token's own claims", async () => {
    await expect(verifyProof(proof)).resolves.toEqual(
      getEveSsoAccessTokenPayload(token),
    );
  });

  it("creates a different proof every time", async () => {
    const again = await createProof(token);
    expect(again).not.toBe(proof);
    await expect(verifyProof(again)).resolves.toBeDefined();
  });

  it("leaves the signature out and copies the payload verbatim", () => {
    const [header, payload, signature] = splitJwt(token);
    expect(proof).not.toContain(signature);
    expect(splitJwt(proof)[1]).toBe(payload);
    expect(splitJwt(proof)[0]).toBe(
      encodeText(
        `{"alg":"GQ256","typ":"JWT","kid":"${header}","pop_aud":"${AUDIENCE}","pop_nonce":"${NONCE}"}`,
      ),
    );
  });

  it("supports an audience and nonce outside ASCII", async () => {
    const options = { audience: 'https://é.example/"', nonce: "日本 ✨" };
    const result = await createProof(token, options);
    await expect(verifyProof(result, options)).resolves.toBeDefined();
  });

  // Claims are the verifier's business.
  it("does not check claims", async () => {
    const expired = await mintToken({ exp: 1 });
    const result = await createProof(expired);
    await expectCode(verifyProof(result), "claim_invalid", "exp");
  });

  it.each([
    ["is empty", () => ""],
    ["is not a string", () => undefined as unknown as string],
    ["has two segments", () => splitJwt(token).slice(0, 2).join(".")],
    ["has four segments", () => `${token}.AAAA`],
    ["has an empty segment", () => `${splitJwt(token)[0]}..AAAA`],
    ["is not base64url", () => token.replace(".", ".=")],
    ["has padding", () => `${token}==`],
    ["has whitespace", () => `${token}\n`],
    ["has a header that is not JSON", () => `${encodeText("{")}.AAAA.AAAA`],
    ["has a header that is not an object", () => `${encodeJson([])}.AAAA.AAAA`],
    [
      "has a critical header extension",
      () => `${encodeJson({ alg: "RS256", crit: ["b64"] })}.AAAA.AAAA`,
    ],
  ])("throws malformed when the token %s", async (_, make) => {
    await expectCode(createProof(make()), "malformed");
  });

  it("throws unsupported_algorithm for an ES256 token", async () => {
    const { privateKey } = await generateKeyPair("ES256");
    const es256 = await mintToken(
      {},
      { key: privateKey, header: { alg: "ES256" } },
    );
    await expectCode(createProof(es256), "unsupported_algorithm");
  });

  it("throws invalid_token when the signature is wrong", async () => {
    const [header, payload, signature] = splitJwt(token);
    const other = await mintToken({ sub: "CHARACTER:EVE:456" });
    const foreign = await mintToken({}, { key: foreignKey });

    await expectCode(createProof(foreign), "invalid_token");
    await expectCode(
      createProof(`${header}.${payload}.${splitJwt(other)[2]}`),
      "invalid_token",
    );
    await expectCode(
      createProof(`${header}.${splitJwt(other)[1]}.${signature}`),
      "invalid_token",
    );
    await expectCode(createProof(`${header}.${payload}.AAAA`), "invalid_token");
  });

  it("does not blame the token or key when Web Crypto fails", async () => {
    const failure = new Error("not available");
    jest.spyOn(crypto.subtle, "importKey").mockRejectedValue(failure);
    await expect(createProof(token)).rejects.toBe(failure);
  });

  // The leading zero and the added n leave the value modulo n unchanged, so the
  // arithmetic alone would accept both.
  it("throws invalid_token for a signature out of range", async () => {
    const withSignature = (from: string, bytes: Uint8Array) =>
      [...splitJwt(from).slice(0, 2), base64url.encode(bytes)].join(".");
    const signature = base64url.decode(splitJwt(token)[2]);

    for (const bytes of [
      Uint8Array.of(0, ...signature),
      new Uint8Array(256),
      numberToBytesBE(modulus, 256),
    ]) {
      await expectCode(
        createProof(withSignature(token, bytes)),
        "invalid_token",
      );
    }

    // Adding n only fits in 256 bytes when the signature is small enough.
    for (let i = 0; i < 2000; i++) {
      const candidate = await mintToken({ jti: String(i) });
      const shifted =
        bytesToNumberBE(base64url.decode(splitJwt(candidate)[2])) + modulus;
      if (shifted >= 1n << 2048n) continue;

      await expect(createProof(candidate)).resolves.toBeDefined();
      await expectCode(
        createProof(withSignature(candidate, numberToBytesBE(shifted, 256))),
        "invalid_token",
      );
      return;
    }
    throw new Error("No signature was small enough to have n added");
  });
});

describe("verifyEveSsoPossessionProof", () => {
  it("accepts proof header members in any order", async () => {
    const reversed = Object.fromEntries(
      Object.entries(proofHeaderFor(token)).reverse(),
    );
    const result = await proveWithHeader(token, encodeJson(reversed));
    await expect(verifyProof(result)).resolves.toBeDefined();
  });

  it("returns a lone scope, or none, as a list", async () => {
    const lone = await createProof(await mintToken({ scp: "publicData" }));
    const none = await createProof(await mintToken({ scp: undefined }));
    await expect(verifyProof(lone)).resolves.toMatchObject({
      scp: ["publicData"],
    });
    await expect(verifyProof(none)).resolves.toMatchObject({ scp: [] });
  });

  it("accepts both issuers and a bare audience", async () => {
    const result = await createProof(
      await mintToken({ iss: "login.eveonline.com", aud: EVE_SSO_AUDIENCE }),
    );
    await expect(verifyProof(result)).resolves.toBeDefined();
  });

  describe("format checks", () => {
    it.each([
      ["is empty", () => ""],
      ["is not a string", () => undefined as unknown as string],
      ["has two segments", () => splitJwt(proof).slice(0, 2).join(".")],
      ["has four segments", () => `${proof}.AAAA`],
      [
        "has an empty segment",
        () => splitJwt(proof).slice(0, 2).join(".") + ".",
      ],
      ["is not base64url", () => `${proof}=`],
      ["has whitespace", () => `${proof}\n`],
      [
        "uses the standard alphabet",
        () => `${splitJwt(proof).slice(0, 2).join(".")}.+/+/`,
      ],
      [
        "has non-zero unused bits",
        () => `${splitJwt(proof).slice(0, 2).join(".")}.AB`,
      ],
      [
        "has a segment of impossible length",
        () => `${splitJwt(proof).slice(0, 2).join(".")}.AAAAA`,
      ],
      ["has a header that is not JSON", () => `${encodeText("x")}.AAAA.AAAA`],
      [
        "has a header that is not an object",
        () => `${encodeJson(null)}.AAAA.AAAA`,
      ],
    ])("throws malformed when the proof %s", async (_, make) => {
      await expectCode(verifyProof(make()), "malformed");
    });

    // Decoding leniently would turn the bad byte into U+FFFD, so two different
    // headers would read as the same nonce.
    it("throws malformed when the proof header is not UTF-8", async () => {
      const [before = "", after = ""] = JSON.stringify({
        ...proofHeaderFor(token),
        pop_nonce: "|",
      }).split("|");
      const encoder = new TextEncoder();
      const header = Uint8Array.of(
        ...encoder.encode(before),
        0xff,
        ...encoder.encode(after),
      );
      await expectCode(
        verifyProof(await proveWithHeader(token, base64url.encode(header)), {
          nonce: "\uFFFD",
        }),
        "malformed",
      );
    });

    it("refuses more than 32,768 characters before decoding", async () => {
      const [header, payload] = splitJwt(proof);
      const pad = (length: number) =>
        `${header}.${payload}.`.padEnd(length, "A");
      // Both lengths decode, so only the limit tells them apart.
      const atLimit = pad(32_768);
      expect(splitJwt(atLimit)[2].length % 4).not.toBe(1);
      await expectCode(verifyProof(atLimit), "invalid_proof");
      await expectCode(verifyProof(pad(32_772)), "malformed");
    });

    it("throws unsupported_algorithm for a raw token", async () => {
      await expectCode(verifyProof(token), "unsupported_algorithm");
    });

    it("throws unsupported_algorithm without an alg", async () => {
      await expectCode(
        verifyProof(`${encodeJson({})}.AAAA.AAAA`),
        "unsupported_algorithm",
      );
    });

    it.each<[string, Record<string, unknown>]>([
      ["an extra member", { extra: "x" }],
      ["a critical extension", { crit: ["x"] }],
      ["no typ", { typ: undefined }],
      ["another typ", { typ: "jwt" }],
      ["no kid", { kid: undefined }],
      ["a numeric kid", { kid: 1 }],
      ["no pop_aud", { pop_aud: undefined }],
      ["a list as pop_aud", { pop_aud: [AUDIENCE] }],
      ["no pop_nonce", { pop_nonce: undefined }],
      ["a numeric pop_nonce", { pop_nonce: 1 }],
      ["an extra member in place of another", { typ: undefined, extra: "x" }],
      ["a kid that is not base64url", { kid: "!" }],
      ["an empty kid", { kid: "" }],
      ["a kid that is not JSON", { kid: "AAAA" }],
      ["a kid that is a plain key id", { kid: KID }],
      ["a kid holding a list", { kid: encodeJson([]) }],
      [
        "a kid with a critical extension",
        { kid: encodeJson({ alg: "RS256", crit: ["b64"] }) },
      ],
    ])("throws malformed for a proof header with %s", async (_, change) => {
      const header = encodeJson({ ...proofHeaderFor(token), ...change });
      await expectCode(
        verifyProof(await proveWithHeader(token, header)),
        "malformed",
      );
    });

    it("throws unsupported_algorithm when the token was not RS256", async () => {
      const kid = encodeJson({ alg: "ES256", kid: KID });
      const header = encodeJson({ ...proofHeaderFor(token), kid });
      await expectCode(
        verifyProof(await proveWithHeader(token, header)),
        "unsupported_algorithm",
      );
    });

    it.each([
      ["not JSON", encodeText("{")],
      ["not an object", encodeJson("text")],
    ])("throws malformed when the payload is %s", async (_, payload) => {
      const [header, , signature] = splitJwt(proof);
      await expectCode(
        verifyProof(`${header}.${payload}.${signature}`),
        "malformed",
      );
    });
  });

  it("rejects a proof made for another audience or nonce", async () => {
    await expectCode(
      verifyProof(proof, { audience: `${AUDIENCE}/` }),
      "audience_mismatch",
    );
    await expectCode(
      verifyProof(proof, { nonce: "nonce-2" }),
      "nonce_mismatch",
    );
  });

  describe.each([
    ["audience", "pop_aud", "audience_mismatch"],
    ["nonce", "pop_nonce", "nonce_mismatch"],
  ] as const)("comparing the %s", (option, member, code) => {
    const value = `https://Verifier.example/${"a".repeat(100)}`;

    it.each([
      ["a different last character", `${value.slice(0, -1)}b`],
      ["a different first character", `x${value.slice(1)}`],
      ["one character fewer", value.slice(0, -1)],
      ["one character more", `${value}a`],
      ["one character before it", `a${value}`],
      ["another letter case", value.toLowerCase()],
      ["a space after it", `${value} `],
    ])("rejects %s, on either side", async (_, other) => {
      const [forValue, forOther] = await Promise.all([
        createProof(token, { [option]: value }),
        createProof(token, { [option]: other }),
      ]);
      await expect(
        verifyProof(forValue, { [option]: value }),
      ).resolves.toBeDefined();
      await expectCode(verifyProof(forValue, { [option]: other }), code);
      await expectCode(verifyProof(forOther, { [option]: value }), code);
    });

    it("rejects an empty one in the proof", async () => {
      const header = encodeJson({ ...proofHeaderFor(token), [member]: "" });
      await expectCode(verifyProof(await proveWithHeader(token, header)), code);
    });
  });

  describe("claims", () => {
    it.each<[string, string, Record<string, unknown>]>([
      ["iss", "another issuer", { iss: "https://evil.example" }],
      ["iss", "text before it", { iss: "https://evil-login.eveonline.com" }],
      ["iss", "text after it", { iss: "https://login.eveonline.com.example" }],
      ["iss", "another letter case", { iss: "https://LOGIN.eveonline.com" }],
      ["iss", "a slash after it", { iss: "https://login.eveonline.com/" }],
      ["iss", "empty text", { iss: "" }],
      ["iss", "no issuer", { iss: undefined }],
      ["iss", "a list", { iss: ["login.eveonline.com"] }],
      ["aud", "another audience", { aud: "Some Other App" }],
      ["aud", "only the client id", { aud: [CLIENT_ID] }],
      ["aud", "text that contains it", { aud: `x${EVE_SSO_AUDIENCE}` }],
      [
        "aud",
        "a list with text that contains it",
        { aud: [`${EVE_SSO_AUDIENCE}x`] },
      ],
      ["aud", "text that starts with it", { aud: `${EVE_SSO_AUDIENCE}x` }],
      [
        "aud",
        "a list with text that ends with it",
        { aud: [`x${EVE_SSO_AUDIENCE}`] },
      ],
      ["aud", "another letter case", { aud: EVE_SSO_AUDIENCE.toLowerCase() }],
      [
        "aud",
        "a list with another letter case",
        { aud: [EVE_SSO_AUDIENCE.toLowerCase()] },
      ],
      ["aud", "no audience", { aud: undefined }],
      ["azp", "another application", { azp: "some-other-eve-app" }],
      ["azp", "text before it", { azp: `x${CLIENT_ID}` }],
      ["azp", "text after it", { azp: `${CLIENT_ID}x` }],
      ["azp", "the start of it", { azp: CLIENT_ID.slice(0, -1) }],
      ["azp", "another letter case", { azp: CLIENT_ID.toUpperCase() }],
      ["azp", "a list", { azp: [CLIENT_ID] }],
      ["azp", "empty text", { azp: "" }],
      ["azp", "no application", { azp: undefined }],
      ["exp", "a past time", { exp: 1 }],
      ["exp", "no expiry", { exp: undefined }],
      ["exp", "text", { exp: "4102444800" }],
      ["nbf", "a future time", { nbf: 4102444800 }],
      ["nbf", "text", { nbf: "1" }],
      ["nbf", "null", { nbf: null }],
    ])("rejects %s with %s", async (claim, _, claims) => {
      const result = await createProof(await mintToken(claims));
      await expectCode(verifyProof(result), "claim_invalid", claim);
    });

    it("treats the current second as expired, and as begun", async () => {
      const now = nowInSeconds();
      const make = async (claims: Record<string, unknown>) =>
        createProof(await mintToken(claims));
      const [expiring, lasting, begun, pending] = await Promise.all([
        make({ exp: now }),
        make({ exp: now + 1 }),
        make({ exp: now + 9, nbf: now }),
        make({ exp: now + 9, nbf: now + 1 }),
      ]);

      jest.spyOn(Date, "now").mockReturnValue(now * 1000);
      await expectCode(verifyProof(expiring), "claim_invalid", "exp");
      await expect(verifyProof(lasting)).resolves.toBeDefined();
      await expect(verifyProof(begun)).resolves.toBeDefined();
      await expectCode(verifyProof(pending), "claim_invalid", "nbf");
    });
  });

  it("reports the first failure in the documented order", async () => {
    const good = {
      header: proofHeaderFor(token) as Record<string, unknown>,
      payload: validClaims() as Record<string, unknown>,
      payloadText: undefined as string | undefined,
      jwks,
    };
    type Attempt = typeof good;
    const inHeader =
      (change: Record<string, unknown>) =>
      (attempt: Attempt): Attempt => ({
        ...attempt,
        header: { ...attempt.header, ...change },
      });
    const inPayload =
      (change: Record<string, unknown>) =>
      (attempt: Attempt): Attempt => ({
        ...attempt,
        payload: { ...attempt.payload, ...change },
      });

    // Last check first: each step adds a flaw that must hide all those before it.
    const steps: [
      EveSsoPossessionProofErrorCode,
      string | undefined,
      (attempt: Attempt) => Attempt,
    ][] = [
      ["invalid_proof", undefined, (attempt) => attempt],
      [
        "unsupported_key",
        undefined,
        (attempt) => ({ ...attempt, jwks: () => ({ kty: "EC" }) }),
      ],
      ["claim_invalid", "nbf", inPayload({ nbf: 4102444800 })],
      ["claim_invalid", "exp", inPayload({ exp: 1 })],
      ["claim_invalid", "azp", inPayload({ azp: "x" })],
      ["claim_invalid", "aud", inPayload({ aud: "x" })],
      ["claim_invalid", "iss", inPayload({ iss: "x" })],
      ["malformed", undefined, (attempt) => ({ ...attempt, payloadText: "{" })],
      ["nonce_mismatch", undefined, inHeader({ pop_nonce: "x" })],
      ["audience_mismatch", undefined, inHeader({ pop_aud: "x" })],
      [
        "unsupported_algorithm",
        undefined,
        inHeader({ kid: encodeJson({ alg: "ES256" }) }),
      ],
      ["malformed", undefined, inHeader({ kid: "AAAA" })],
      ["unsupported_algorithm", undefined, inHeader({ alg: "RS256" })],
    ];

    let attempt = good;
    for (const [code, claim, addFlaw] of steps) {
      attempt = addFlaw(attempt);
      const { header, payload, payloadText } = attempt;
      await expectCode(
        verifyProof(
          `${encodeJson(header)}.${encodeText(payloadText ?? JSON.stringify(payload))}.AAAA`,
          { jwks: attempt.jwks },
        ),
        code,
        claim,
      );
    }
  });

  describe("tampering", () => {
    /** Swap one character for another of the base64url alphabet. */
    const alter = (text: string, index: number) =>
      text.slice(0, index) +
      (text[index] === "A" ? "B" : "A") +
      text.slice(index + 1);

    it.each([
      ["header", 0],
      ["payload", 1],
      ["signature part", 2],
    ])("never accepts a changed %s", async (_, segment) => {
      const segments = splitJwt(proof);
      const original = segments[segment] ?? "";
      const last = original.length - 1;
      const indexes = new Set(
        Array.from({ length: 48 }, (_, i) => Math.round((i * last) / 47)),
      );
      for (const index of indexes) {
        const altered = segments.map((value, i) =>
          i === segment ? alter(value, index) : value,
        );
        await expect(verifyProof(altered.join("."))).rejects.toThrow();
      }
    });

    // 3072-bit proofs do not fill their last base64url character, so its spare
    // bits could be changed without changing a single decoded byte.
    it("never accepts a changed last character", async () => {
      const pair = await generateKeyPair("RS256", {
        extractable: true,
        modulusLength: 3072,
      });
      const options = { jwks: await jwksOf(pair.publicKey) };
      const long = await createProof(
        await mintToken({}, { key: pair.privateKey }),
        options,
      );
      await expect(verifyProof(long, options)).resolves.toBeDefined();

      const alphabet =
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
      for (const char of alphabet) {
        if (char === long.at(-1)) continue;
        await expect(
          verifyProof(long.slice(0, -1) + char, options),
        ).rejects.toThrow(EveSsoPossessionProofError);
      }
    });

    it("rejects responses of 0 and n", async () => {
      const [header, payload, signature] = splitJwt(proof);
      for (const value of [0n, modulus]) {
        const bytes = base64url.decode(signature).slice();
        bytes.set(numberToBytesBE(value, 256), 32);
        await expectCode(
          verifyProof(`${header}.${payload}.${base64url.encode(bytes)}`),
          "invalid_proof",
        );
      }
    });

    it("rejects a proof of a token signed by another key", async () => {
      const foreign = await createProof(
        await mintToken({}, { key: foreignKey }),
        { jwks: foreignJwks },
      );
      await expect(
        verifyProof(foreign, { jwks: foreignJwks }),
      ).resolves.toBeDefined();
      await expectCode(verifyProof(foreign), "invalid_proof");
    });
  });
});

describe.each([
  ["createEveSsoPossessionProof", () => token, createProof],
  ["verifyEveSsoPossessionProof", () => proof, verifyProof],
])("%s", (_, input, run) => {
  describe("options", () => {
    it.each(["audience", "nonce"])("requires %s", async (name) => {
      for (const value of ["", undefined, null, 1, ["x"]]) {
        await expect(run(input(), { [name]: value })).rejects.toThrow(
          TypeError,
        );
      }
    });
  });

  describe("key resolution", () => {
    it("passes on what the resolver throws, unchanged", async () => {
      const failure = new Error("network down");
      await expect(
        run(input(), { jwks: () => Promise.reject(failure) }),
      ).rejects.toBe(failure);
      await expect(
        run(input(), {
          jwks: () => {
            throw failure;
          },
        }),
      ).rejects.toBe(failure);
      await expect(
        run(input(), { jwks: createLocalJWKSet({ keys: [] }) }),
      ).rejects.toMatchObject({ code: "ERR_JWKS_NO_MATCHING_KEY" });
    });

    it("asks for the original key, without handing over the signature", async () => {
      const resolver = jest.fn<
        ReturnType<JWTVerifyGetKey>,
        Parameters<JWTVerifyGetKey>
      >(() => Promise.resolve(publicKey));
      await run(input(), { jwks: resolver });

      const [header, payload, signature] = splitJwt(token);
      expect(resolver).toHaveBeenCalledTimes(1);
      expect(resolver).toHaveBeenCalledWith(
        { alg: "RS256", kid: KID, typ: "JWT" },
        { protected: header, payload, signature: "" },
      );
      expect(JSON.stringify(resolver.mock.calls)).not.toContain(signature);
    });

    it("reads a key in any form a resolver may return", async () => {
      for (const key of [
        publicJwk,
        createPublicKey({ key: publicJwk as JsonWebKey, format: "jwk" }),
        publicKey,
      ]) {
        await expect(run(input(), { jwks: () => key })).resolves.toBeDefined();
      }
    });

    // Browsers refuse to import such a key, but Node.js does not, so what is
    // imported has to be checked as well as the outcome.
    it("accepts a JWK whose numbers start with a zero byte", async () => {
      const importKey = jest.spyOn(crypto.subtle, "importKey");
      const pad = (value = "") =>
        base64url.encode(Uint8Array.of(0, ...base64url.decode(value)));
      const key = { kty: "RSA", n: pad(publicJwk.n), e: pad(publicJwk.e) };

      await expect(run(input(), { jwks: () => key })).resolves.toBeDefined();
      for (const [, imported] of importKey.mock.calls) {
        expect(imported).toMatchObject({ n: publicJwk.n, e: publicJwk.e });
      }
    });

    it("throws unsupported_key for a key it cannot use", async () => {
      const ofBits = (bits: number): JWK => ({
        kty: "RSA",
        e: "AQAB",
        n: base64url.encode(
          numberToBytesBE((1n << BigInt(bits - 1)) + 1n, Math.ceil(bits / 8)),
        ),
      });
      const { d: _d, ...ecJwk } = await exportJWK(
        (await generateKeyPair("ES256", { extractable: true })).publicKey,
      );
      const keys: [string, unknown][] = [
        ["2047 bits", ofBits(2047)],
        ["4097 bits", ofBits(4097)],
        ["e = 3", { ...publicJwk, e: "Aw" }],
        ["no e", { kty: "RSA", n: publicJwk.n }],
        ["no n", { kty: "RSA", e: "AQAB" }],
        ["n that is not base64url", { ...publicJwk, n: "!" }],
        ["an EC key", ecJwk],
        ["another key type with RSA members", { ...publicJwk, kty: "oct" }],
        ["a symmetric key", new Uint8Array(32)],
        ["a key that cannot be exported", await importUnexportable()],
        ["no key", undefined],
        ["null", null],
      ];
      for (const [, key] of keys) {
        await expectCode(
          run(input(), { jwks: () => key as JWK }),
          "unsupported_key",
        );
      }
    });

    it("throws unsupported_key for a real 1024-bit key", async () => {
      const { publicKey: small } = await crypto.subtle.generateKey(
        {
          name: "RSASSA-PKCS1-v1_5",
          hash: "SHA-256",
          modulusLength: 1024,
          publicExponent: Uint8Array.of(1, 0, 1),
        },
        true,
        ["sign", "verify"],
      );
      await expectCode(run(input(), { jwks: () => small }), "unsupported_key");
    });

    // Not the token's key, so failing later than the key check is the point.
    it("supports exactly 2048 to 4096 bits", async () => {
      for (const bits of [2048, 4096]) {
        const n = numberToBytesBE((1n << BigInt(bits - 1)) + 1n, bits / 8);
        const key = { kty: "RSA", e: "AQAB", n: base64url.encode(n) };
        await expect(run(input(), { jwks: () => key })).rejects.toMatchObject({
          code: expect.stringMatching(/^invalid_(token|proof)$/) as string,
        });
      }
    });
  });
});

const importUnexportable = () =>
  importJWK(publicJwk, "RS256", { extractable: false });

describe("verifyEveSsoPossessionProof options", () => {
  it("requires clientId", async () => {
    for (const clientId of ["", undefined, null, 1]) {
      await expect(
        verifyProof(proof, { clientId: clientId as string }),
      ).rejects.toThrow(TypeError);
    }
  });

  it("does not resolve a key when a cheaper check fails", async () => {
    const resolver = jest.fn<ReturnType<JWTVerifyGetKey>, []>();
    await expectCode(
      verifyProof(proof, { jwks: resolver, clientId: "x" }),
      "claim_invalid",
      "azp",
    );
    expect(resolver).not.toHaveBeenCalled();
  });
});

describe("secrecy", () => {
  it("keeps the token and its claims out of every error", async () => {
    const [header, payload, signature] = splitJwt(token);
    const foreign = await mintToken({}, { key: foreignKey });
    const attempts = [
      createProof(foreign),
      createProof(`${token}.${signature}`),
      createProof(`${encodeText(`{"alg":${signature}`)}.${payload}.AAAA`),
      createProof(token, { jwks: () => ({ kty: "EC" }) }),
      verifyProof(token),
      verifyProof(proof, { nonce: "x" }),
      verifyProof(proof, { audience: "x" }),
      verifyProof(proof, { clientId: "x" }),
      verifyProof(proof, { jwks: foreignJwks }),
    ];
    for (const result of await Promise.allSettled(attempts)) {
      const error =
        result.status === "rejected"
          ? (result.reason as EveSsoPossessionProofError)
          : undefined;
      expect(error).toBeInstanceOf(EveSsoPossessionProofError);
      expect(error?.cause).toBeUndefined();
      const text = `${error?.message} ${JSON.stringify(error)}`;
      for (const secret of [
        header,
        payload,
        signature.slice(0, 16),
        splitJwt(foreign)[2].slice(0, 16),
        CLIENT_ID,
        "Test Pilot",
        "CHARACTER",
        NONCE,
      ]) {
        expect(text).not.toContain(secret);
      }
    }
  });
});

describe("package", () => {
  it("does not accept a proof as an access token", async () => {
    await expect(verifyEveSsoAccessToken(proof, { jwks })).rejects.toThrow();
  });

  it("exports the public functions and nothing internal", () => {
    expect(Object.keys(publicApi).sort()).toEqual([
      "EVE_SSO_AUDIENCE",
      "EVE_SSO_ISSUERS",
      "EVE_SSO_JWKS_URI",
      "EveSsoPossessionProofError",
      "EveSsoTokenError",
      "REFRESH_TOKEN_ENDPOINT",
      "TOKEN_ENDPOINT",
      "createEveSsoPossessionProof",
      "exchangeEveSsoToken",
      "getEveSsoAccessTokenPayload",
      "refreshEveSsoToken",
      "verifyEveSsoAccessToken",
      "verifyEveSsoPossessionProof",
    ]);
  });

  it("fetches EVE's keys once for every function", async () => {
    const fetchSpy = jest
      .spyOn(globalThis, "fetch")
      .mockImplementation(() =>
        Promise.resolve(
          Response.json({ keys: [{ ...publicJwk, kid: KID, alg: "RS256" }] }),
        ),
      );

    const options = { jwks: undefined };
    await verifyEveSsoAccessToken(token);
    await expect(
      verifyProof(await createProof(token, options), options),
    ).resolves.toBeDefined();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(
      publicApi.EVE_SSO_JWKS_URI,
      expect.anything(),
    );
  });
});
