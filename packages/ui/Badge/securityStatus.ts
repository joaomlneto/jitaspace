/**
 * EVE Online solar-system security-status helpers.
 *
 * The canonical CCP colour ramp runs from deep blue (1.0 high-sec) through
 * yellow (0.5), red (0.1) and finally purple for null-sec (<= 0.0). These
 * helpers are the single source of truth for that ramp so the security badge
 * and any richer displays (hero panels, maps, ...) stay consistent.
 */

import { formatSecurityStatus } from "@jitaspace/utils";

/** Null-sec purple — also the fallback for any out-of-range value. */
const NULL_SEC_COLOR = "#813861";

/** Background colour for each rounded security tier. */
const SECURITY_STATUS_COLORS: Record<string, string> = {
  "1.0": "#4072D9",
  "0.9": "#5597E3",
  "0.8": "#72C9F2",
  "0.7": "#81D7A7",
  "0.6": "#8FE269",
  "0.5": "#F5FD93",
  "0.4": "#CC722C",
  "0.3": "#BE4E26",
  "0.2": "#AB2923",
  "0.1": "#692623",
  "0.0": NULL_SEC_COLOR,
};

/**
 * Rounded tiers whose backgrounds need dark text for contrast: those where
 * dark text beats white. 0.9 is 6.3:1 dark against 2.7:1 white, and 0.4 is
 * 5.5:1 against 3.1:1. 1.0 is a near-tie (about 4.1:1 either way) and stays
 * white.
 */
const LIGHT_SECURITY_TIERS = new Set([
  "0.4",
  "0.5",
  "0.6",
  "0.7",
  "0.8",
  "0.9",
]);

/** Hex background colour for a security status. */
export const securityStatusColor = (securityStatus: number): string =>
  SECURITY_STATUS_COLORS[formatSecurityStatus(securityStatus)] ??
  NULL_SEC_COLOR;

/** Whether a tier's background is bright enough to require dark text. */
export const isLightSecurityStatus = (securityStatus: number): boolean =>
  LIGHT_SECURITY_TIERS.has(formatSecurityStatus(securityStatus));

// The rounding and band rules live in @jitaspace/utils, so code without React
// (the Discord bot) can share them; re-exported here for existing importers.
export {
  formatSecurityStatus,
  roundSecurityStatus,
  securityStatusBand,
} from "@jitaspace/utils";
export type { SecurityBand } from "@jitaspace/utils";
