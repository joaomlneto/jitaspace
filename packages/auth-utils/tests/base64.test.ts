import { base64UrlToBytes, bytesToBase64Url } from "../utils/base64";

describe("bytesToBase64Url and base64UrlToBytes", () => {
  it("match Buffer for every byte value and padding remainder", () => {
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);
    for (const length of [1, 2, 3, 254, 255, 256]) {
      const bytes = all.slice(256 - length);
      const encoded = Buffer.from(bytes).toString("base64url");
      expect(bytesToBase64Url(bytes)).toBe(encoded);
      expect(Array.from(base64UrlToBytes(encoded) ?? [])).toEqual(
        Array.from(bytes),
      );
    }
  });

  it.each([
    ["nothing", ""],
    ["padding", "AA=="],
    ["the standard alphabet", "+/+/"],
    ["whitespace", "AAAA\n"],
    ["an impossible length", "AAAAA"],
    // Decodes to the same byte as "AA", so accepting it would make the encoding
    // ambiguous.
    ["non-zero unused bits", "AB"],
  ])("refuses %s", (_, input) => {
    expect(base64UrlToBytes(input)).toBeNull();
  });
});
