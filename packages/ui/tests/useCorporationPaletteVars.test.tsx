import { describe, expect, it } from "@jest/globals";
import { MantineProvider } from "@mantine/core";
import { renderHook } from "@testing-library/react";

import { corporationPaletteStyles } from "../CorporationPalette/corporationPaletteStyles";
import { useCorporationPaletteVars } from "../CorporationPalette/useCorporationPaletteVars";

const vars = (colors: string[]) =>
  renderHook(() => useCorporationPaletteVars(colors), {
    wrapper: MantineProvider,
  }).result.current as Record<string, string | undefined>;

describe("useCorporationPaletteVars", () => {
  it("sets nothing without a palette", () => {
    expect(vars([])).toEqual({});
  });

  it("edges the ticker only in the scheme whose card it blends into", () => {
    expect(vars(["#202020"])["--corp-ticker-edge"]).toBe(
      "light-dark(transparent, var(--mantine-color-dark-4))",
    );
    expect(vars(["#ffffff"])["--corp-ticker-edge"]).toBe(
      "light-dark(var(--mantine-color-gray-3), transparent)",
    );
  });

  // `light-dark()` takes colours only. Around a whole shadow or gradient the
  // browser drops the declaration, and jsdom does not notice.
  it("keeps light-dark() to colours, never around a shadow or gradient", () => {
    expect(vars(["#0a3db0", "#f6ed0a"])["--corp-wash"]).toMatch(
      /^linear-gradient\(135deg in oklab(, light-dark\(#[0-9a-f]{6}, #[0-9a-f]{6}\) \d+%){2}\)$/,
    );
    expect(corporationPaletteStyles.wash.background).not.toContain(
      "light-dark",
    );
    expect(corporationPaletteStyles.tickerEdge.boxShadow).toBe(
      "0 0 0 1px var(--corp-ticker-edge, transparent)",
    );
  });
});
