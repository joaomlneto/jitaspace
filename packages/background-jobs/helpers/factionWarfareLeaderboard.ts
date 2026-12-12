const STATS = ["kills", "victory_points"] as const;
const PERIODS = ["active_total", "last_week", "yesterday"] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The entries of one of ESI's faction warfare leaderboards. The response
 * holds a ranked list per statistic and period,
 * `{ kills: { yesterday: [{ amount, <id> }], … }, victory_points: { … } }`;
 * this flattens it to one entry per place on a list, carrying the `stat` and
 * `period` of the list it came from. Null if any list is missing.
 */
export function leaderboardEntries(response: unknown): unknown[] | null {
  if (!isRecord(response)) return null;
  const entries: unknown[] = [];
  for (const stat of STATS) {
    const periods = response[stat];
    if (!isRecord(periods)) return null;
    for (const period of PERIODS) {
      const list = periods[period];
      if (!Array.isArray(list)) return null;
      for (const place of list as unknown[]) {
        entries.push(isRecord(place) ? { ...place, stat, period } : place);
      }
    }
  }
  return entries;
}
