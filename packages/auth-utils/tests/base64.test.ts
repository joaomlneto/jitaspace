import { base64UrlToBytes } from "../utils/base64";

describe("base64UrlToBytes", () => {
  it("matches Buffer for every byte value and padding remainder", async () => {
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);
    for (const length of [1, 2, 3, 254, 255, 256]) {
      const bytes = all.slice(256 - length);
      const encoded = Buffer.from(bytes).toString("base64url");
      expect(Array.from((await base64UrlToBytes(encoded)) ?? [])).toEqual(
        Array.from(bytes),
      );
    }
  });

  it.each([
    ["nothing", ""],
    ["padding", "AA=="],
    ["the standard alphabet", "+/+/"],
    ["whitespace", "AAAA\n"],
    ["other characters", "AA*A"],
    ["an impossible length", "AAAAA"],
    // Decodes to the same byte as "AA", so accepting it would make the encoding
    // ambiguous.
    ["non-zero unused bits", "AB"],
  ])("refuses %s", async (_, input) => {
    await expect(base64UrlToBytes(input)).resolves.toBeNull();
  });
});
