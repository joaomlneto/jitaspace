import { describe, expect, it } from "@jest/globals";

import { typeImageUrl } from "../src/images";

describe("typeImageUrl", () => {
  it("addresses an item's image on our icon server", () => {
    expect(typeImageUrl(587, "render", 512)).toBe(
      "https://icons.jita.space/types/587/render?size=512",
    );
  });
});
