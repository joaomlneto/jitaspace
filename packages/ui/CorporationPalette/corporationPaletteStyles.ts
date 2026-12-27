import type { CSSProperties } from "react";

/**
 * The wash and the ticker edge depend on the card surface, which differs per
 * colour scheme (and per app theme): `useCorporationPaletteVars` sets both.
 *
 * Inline styles rather than a CSS module, so the packages that render these
 * need no CSS-module support in their bundler, tests or type-check.
 */
export const corporationPaletteStyles = {
  /** Tints a surface with the corporation's colours. */
  wash: {
    background: "var(--corp-wash, transparent)",
  },
  /** A hairline around the ticker where its fill is too close to the surface. */
  tickerEdge: {
    boxShadow: "0 0 0 1px var(--corp-ticker-edge, transparent)",
  },
  /** Transparent logos would otherwise show the wash through them. */
  logoBacking: {
    backgroundColor:
      "light-dark(var(--mantine-color-white), var(--mantine-color-dark-6))",
  },
} satisfies Record<string, CSSProperties>;
