/**
 * EVE Online solar-system security-status rules, shared by the UI's badges and
 * by code without React (the Discord bot).
 */

/**
 * Round a raw security status to its displayed tier (one decimal, clamped at
 * 0.0 — EVE never shows a negative security number with a distinct colour).
 *
 * Any positive status is low-sec, so one below 0.05 is shown as 0.1 rather
 * than rounding down to null-sec's 0.0, matching `securityStatusBand`.
 */
export const roundSecurityStatus = (securityStatus: number): number => {
  if (securityStatus > 0 && securityStatus < 0.05) return 0.1;
  return Math.round(Math.max(securityStatus, 0) * 10) / 10;
};

/** Displayed security value, e.g. `0.9`, `0.0`. */
export const formatSecurityStatus = (securityStatus: number): string =>
  roundSecurityStatus(securityStatus).toFixed(1);

export type SecurityBand = "High-Sec" | "Low-Sec" | "Null-Sec";

/**
 * Coarse security band a system belongs to. High-sec is any status that rounds
 * to >= 0.5, low-sec is any positive status below that, everything else (0.0
 * and below, including wormhole space) is null-sec.
 */
export const securityStatusBand = (securityStatus: number): SecurityBand => {
  if (Math.round(securityStatus * 10) / 10 >= 0.5) return "High-Sec";
  if (securityStatus > 0) return "Low-Sec";
  return "Null-Sec";
};
