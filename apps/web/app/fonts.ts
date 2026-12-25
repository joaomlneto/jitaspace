import { JetBrains_Mono, Rajdhani } from "next/font/google";

/**
 * Web fonts for the EVE themes (`themes/eve.ts`), self-hosted by
 * next/font — the CSP's `font-src 'self'` would block Google's own CDN. Each
 * exposes a CSS variable the theme's font stacks start with; the root layout
 * puts the variables on <html>.
 *
 * Rajdhani is preloaded because the Default theme is an EVE one, so nearly every
 * visitor renders text in it. Left for the browser to find in the CSS, it
 * arrived after the first paint on a slow phone, and the swap from the fallback
 * font rewrapped header rows and moved everything below them (a layout shift of
 * up to 0.16 on station, region and faction pages). `subsets` only chooses which
 * files are preloaded: the four Latin ones, about 9 KB each. Every other subset
 * is still declared and loads when a page needs it. The Minimal theme now
 * downloads those 36 KB too.
 *
 * With `cacheComponents` the preload is not a `<link>` in the HTML: React sends
 * it as a `Link: <…>; rel=preload; as="font"` response header (the `headers` of
 * each `.next/server/app/*.meta`), which the browser acts on even sooner.
 *
 * JetBrains Mono is not preloaded: preloading it as well removed no further
 * shift on those pages, and its Latin file is 40 KB. A browser fetches it only
 * once text actually renders in that family.
 */
export const rajdhani = Rajdhani({
  weight: ["400", "500", "600", "700"],
  subsets: ["latin"],
  display: "swap",
  preload: true,
  variable: "--font-rajdhani",
});

export const jetBrainsMono = JetBrains_Mono({
  subsets: ["latin", "latin-ext"],
  display: "swap",
  preload: false,
  variable: "--font-jetbrains-mono",
});
