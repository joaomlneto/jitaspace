import type { JWTVerifyGetKey } from "jose";
import { shake256 } from "@noble/hashes/sha3.js";
import { createLocalJWKSet } from "jose";

import { base64UrlToBytes } from "../utils/base64";
import { bytesToBigInt } from "../utils/gq";

/**
 * A fixed proof that pins the wire format. OpenPubkey's own Go `gq` package
 * accepts it, so if a change breaks it, the change is wrong — never the values.
 *
 * The key and the token are synthetic. EVE never issued this token.
 */
export const VECTOR = {
  n: "8zYJWXMNIN5_D5WSq-fNRDn92pMMNh65-n85vaauesX_qn1c7WLjYJVA4pJ7k_IuQgSFBk6reUaFTw1MiPfH0Y-vPBr408RVQsM39DDht7xmIi9ri2YzDC0Fl7pHHNMNvYyssU9XsFmt4zeJ-MgoN_JRUTj84Hgh8DaK8lKpreZ5vFkuxY69iMF_kWs5wKGXnGyS9mgvDXx6NjxnW_rYN4VnLBge-9y4jlvmK1uppAhMG3f2fDcUlZnU4SblFsOpVLvs8RhzhM90FqmzBRubVhn2X3jJWQ6-WpqsBdbW6eQs03EbAxNMYVVLNQIn3hT-7SWUn8LtmNwhZKQywtd0JQ",
  token:
    "eyJhbGciOiJSUzI1NiIsImtpZCI6InRlc3Qta2V5IiwidHlwIjoiSldUIn0.eyJzY3AiOiJwdWJsaWNEYXRhIiwic3ViIjoiQ0hBUkFDVEVSOkVWRToxMjMiLCJhenAiOiJ0ZXN0LWNsaWVudCIsImF1ZCI6WyJ0ZXN0LWNsaWVudCIsIkVWRSBPbmxpbmUiXSwibmFtZSI6IlRlc3QgUGlsb3QiLCJleHAiOjQxMDI0NDQ4MDAsImlhdCI6MTc2NzIyNTYwMCwiaXNzIjoiaHR0cHM6Ly9sb2dpbi5ldmVvbmxpbmUuY29tIn0.ey_oqOwOq_Mt5Ae1_FWXXzTcxFlt4H3ft8UmZSDxYpwF43ZDGZoNRjTEj9cyOCj6WRAN3M9PYg4sxLayylC2bFarZvedF4Coj00hYsHrZ6Tf8SCAhZ5kADxhkJHPhJeFHj-YQzNecULEo-YGzVnr8NuASrlR6kGM3fHJI_8PEjvtDeBIeWwBxq3cacsF25e2hrjECJA8I6rGHnYDJIryFVFFgOrQKfEZJu-Ol4B8kQUJXCtsE9CNyUPciy0kFdMUQc5VXhAAFsJDO37tQh_LSrhMEb1D9Gmy_wOUWcqrglN5sI7ihYKamB_m8vHT3pHF0tVeehKiIGZMmDkxvJcwAA",
  audience: "https://verifier.example",
  nonce: "test-nonce",
  clientId: "test-client",
  sha256OfW: "31adc8f5374df50aae09732710050b561547e2a975a799a18a59427d92a23b5a",
  r: "b42a3f150b34d6a43ab8dd8d3ea65c259f309689ac83af278ea9224cc27360d3",
  proofLength: 5971,
  sha256OfProof:
    "96f1347ef84ecb0c20f20f1ad499697800ab7ef78f93ca2ab712ed4913aad96c",
};

/** Decode base64url that the test knows to be valid. */
export const decode = (input: string): Uint8Array => {
  const bytes = base64UrlToBytes(input);
  if (bytes === null) throw new Error("Test input is not base64url");
  return bytes;
};

export const VECTOR_N = bytesToBigInt(decode(VECTOR.n));

/** The per-round randomness the vector was made with. */
export const VECTOR_RANDOMNESS = Array.from(
  { length: 16 },
  (_, i) =>
    bytesToBigInt(
      shake256(new TextEncoder().encode(`gq-test-r-${i}`), { dkLen: 256 }),
    ) % VECTOR_N,
);

export const vectorJwks: JWTVerifyGetKey = createLocalJWKSet({
  keys: [
    {
      kty: "RSA",
      n: VECTOR.n,
      e: "AQAB",
      kid: "test-key",
      alg: "RS256",
      use: "sig",
    },
  ],
});
