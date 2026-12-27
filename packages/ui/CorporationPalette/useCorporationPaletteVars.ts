"use client";

import type { CSSProperties } from "react";
import { useMemo } from "react";
import { useMantineTheme } from "@mantine/core";

import {
  getCorporationPaletteWash,
  tickerNeedsEdge,
} from "./corporationPalette";

/**
 * CSS variables for a corporation's palette wash and ticker edge, computed
 * against the current theme's card surface in both colour schemes (Mantine's
 * Card is `white` in light and `dark[6]` in dark). Spread the result onto an
 * element that contains both the wash and the ticker badge.
 *
 * `light-dark()` picks the scheme in CSS rather than in render, which keeps the
 * server and client markup identical. It only takes colours: around a whole
 * gradient or shadow it is invalid, and the browser drops the declaration.
 */
export const useCorporationPaletteVars = (
  colors: readonly string[],
): CSSProperties => {
  const theme = useMantineTheme();
  const light = theme.white;
  const dark = theme.colors.dark[6];
  const key = colors.join(",");

  return useMemo(() => {
    const palette = key ? key.split(",") : [];
    if (palette.length === 0) return {};
    const edge = (surface: string, border: string) =>
      tickerNeedsEdge(palette, surface) ? border : "transparent";
    return {
      "--corp-wash": getCorporationPaletteWash(palette, { light, dark }),
      "--corp-ticker-edge": `light-dark(${edge(light, "var(--mantine-color-gray-3)")}, ${edge(dark, "var(--mantine-color-dark-4)")})`,
    } as CSSProperties;
  }, [key, light, dark]);
};
