const hexToBytes = (hex: string): Uint8Array<ArrayBuffer> | null => {
  if (hex.length % 2 !== 0 || !/^[\da-f]*$/i.test(hex)) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
};

export interface VerifyDiscordRequestOptions {
  /** The application's public key, from the developer portal (hex). */
  publicKey: string;
  /** The `X-Signature-Ed25519` header. */
  signature: string | null;
  /** The `X-Signature-Timestamp` header. */
  timestamp: string | null;
  /** The raw request body, exactly as received. */
  body: string;
}

/**
 * Checks that an interaction request really comes from Discord: it signs the
 * timestamp followed by the raw body with the application's Ed25519 key.
 * Discord sends test requests with bad signatures when the endpoint URL is
 * saved, and refuses the URL unless they are rejected.
 */
export async function verifyDiscordRequest({
  publicKey,
  signature,
  timestamp,
  body,
}: VerifyDiscordRequestOptions): Promise<boolean> {
  if (!signature || !timestamp) return false;
  const key = hexToBytes(publicKey);
  const sig = hexToBytes(signature);
  if (!key || !sig) return false;
  try {
    const cryptoKey = await crypto.subtle.importKey(
      "raw",
      key,
      { name: "Ed25519" },
      false,
      ["verify"],
    );
    return await crypto.subtle.verify(
      { name: "Ed25519" },
      cryptoKey,
      sig,
      new TextEncoder().encode(timestamp + body),
    );
  } catch {
    // A malformed key or signature is a failed check, not a server error.
    return false;
  }
}
