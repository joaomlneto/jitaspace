import { formatDistanceStrict } from "date-fns";

/**
 * Number and date formatting shared by the entity pages. Fixed to `en-US` and
 * UTC (EVE time), not the browser's locale, so the server render and
 * hydration print the same thing.
 */

const integerFormat = new Intl.NumberFormat("en-US");
const decimalFormat = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 1,
});
const percentFormat = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 1,
});

/** `12345` → `12,345`. */
export const formatInteger = (value: number) => integerFormat.format(value);
/** "1 epic arc", "2 epic arcs". */
export const formatCountOf = (value: number, one: string, many: string) =>
  `${formatInteger(value)} ${value === 1 ? one : many}`;
/** `3.14159` → `3.1`. */
export const formatDecimal = (value: number) => decimalFormat.format(value);
/** `0.123` → `12.3%`. */
export const formatPercent = (fraction: number) =>
  percentFormat.format(fraction);

/** The `YYYY-MM-DD` of an ISO timestamp, in UTC (EVE time). */
export const formatDate = (iso: string) => iso.slice(0, 10);

/** `HH:mm` of an ISO timestamp, in UTC (EVE time). */
export const formatUtcTime = (iso: string) => iso.slice(11, 16);

/** `YYYY-MM-DD HH:mm` of an ISO timestamp, in UTC (EVE time). */
export const formatDateTime = (iso: string) =>
  `${formatDate(iso)} ${formatUtcTime(iso)}`;

/** "11 years" — how long ago `iso` was, measured from `now`. */
export const formatAge = (iso: string, now: string) =>
  formatDistanceStrict(new Date(iso), new Date(now));

/** "2d 4h", "3h 12m", "45m": short enough for a table cell. */
export function formatDuration(ms: number): string {
  const totalMinutes = Math.max(0, Math.floor(ms / 60000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

/** Relative to now: "in 3h 12m" or "2d 4h ago". */
export function formatRelative(time: number, now: number): string {
  return time >= now
    ? `in ${formatDuration(time - now)}`
    : `${formatDuration(now - time)} ago`;
}
