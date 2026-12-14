import { generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it } from "@jest/globals";

import { verifyDiscordRequest } from "../verify";

/** A request signed the way Discord signs one: timestamp + body, Ed25519. */
function signed(
  body: string,
  timestamp = String(Math.floor(Date.now() / 1000)),
) {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  // The raw 32-byte key is the tail of its DER (SPKI) encoding.
  const rawPublicKey = publicKey
    .export({ format: "der", type: "spki" })
    .subarray(-32);
  return {
    publicKey: rawPublicKey.toString("hex"),
    signature: sign(null, Buffer.from(timestamp + body), privateKey).toString(
      "hex",
    ),
    timestamp,
    body,
  };
}

describe("verifyDiscordRequest", () => {
  it("accepts a request signed with the application's key", async () => {
    expect(await verifyDiscordRequest(signed('{"type":1}'))).toBe(true);
  });

  it("rejects a body that was changed after signing", async () => {
    const request = signed('{"type":1}');
    expect(await verifyDiscordRequest({ ...request, body: '{"type":2}' })).toBe(
      false,
    );
  });

  it("rejects a different timestamp", async () => {
    const request = signed('{"type":1}');
    expect(
      await verifyDiscordRequest({
        ...request,
        timestamp: String(Number(request.timestamp) + 1),
      }),
    ).toBe(false);
  });

  it("rejects a correctly signed request that is too old to be new", async () => {
    const request = signed('{"type":1}', "1700000000");
    expect(await verifyDiscordRequest(request)).toBe(false);
    // The same request, checked within five minutes of its timestamp.
    expect(
      await verifyDiscordRequest({ ...request, now: 1_700_000_299_000 }),
    ).toBe(true);
    expect(
      await verifyDiscordRequest({ ...request, now: 1_700_000_301_000 }),
    ).toBe(false);
  });

  it("rejects missing or malformed headers without throwing", async () => {
    const request = signed("{}");
    expect(await verifyDiscordRequest({ ...request, signature: null })).toBe(
      false,
    );
    expect(await verifyDiscordRequest({ ...request, timestamp: null })).toBe(
      false,
    );
    expect(
      await verifyDiscordRequest({ ...request, signature: "not hex" }),
    ).toBe(false);
    expect(await verifyDiscordRequest({ ...request, publicKey: "abcd" })).toBe(
      false,
    );
  });
});
