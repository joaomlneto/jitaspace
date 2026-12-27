import { describe, expect, it } from "@jest/globals";

import { abbreviateIsk } from "../src/isk";

describe("abbreviateIsk", () => {
  it.each<[number, number, string]>([
    [0, 1, "0"],
    [0.5, 1, "0.5"],
    [12_500, 1, "12.5K"],
    [-350_000_000, 1, "-350M"],
    [2.5e15, 1, "2500T"],
    // The unit is chosen after rounding.
    [999_950, 1, "1M"],
    [999_950, 2, "999.95K"],
  ])("abbreviates %p to %p digits as %s", (amount, digits, expected) => {
    expect(abbreviateIsk(amount, digits)).toBe(expected);
  });
});
