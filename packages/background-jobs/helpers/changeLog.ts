/**
 * An insert-only change log of what an ESI endpoint lists, such as
 * MarketPrice: a row per key from the reading in which its values changed,
 * holding them until the key's next row, and an `isDeleted` row from the
 * reading in which ESI stopped listing the key.
 */

/** Each key's latest row: its values, or null for an `isDeleted` row. */
export type LatestRows<Key, Values> = Map<Key, Values | null>;

/** A row to add: the key's new values, or null for an `isDeleted` row. */
export interface Change<Key, Values> {
  key: Key;
  values: Values | null;
}

/**
 * The rows a complete reading adds to a change log whose latest rows are
 * `latest`: a key that is new, listed again or whose values changed gets its
 * values, and a key ESI no longer lists gets an `isDeleted` row. `latest` is
 * updated to match, so it can be handed the next reading.
 */
export function applyReading<Key, Values>(
  latest: LatestRows<Key, Values>,
  reading: ReadonlyMap<Key, Values>,
  same: (a: Values, b: Values) => boolean,
): Change<Key, Values>[] {
  const changes: Change<Key, Values>[] = [];
  for (const [key, values] of reading) {
    const previous = latest.get(key);
    if (previous == null || !same(previous, values)) {
      changes.push({ key, values });
      latest.set(key, values);
    }
  }
  for (const [key, values] of latest) {
    if (values !== null && !reading.has(key)) {
      changes.push({ key, values: null });
      latest.set(key, null);
    }
  }
  return changes;
}

/**
 * Each key's newest `validFrom`, as from a `groupBy` with `_max`, grouped by
 * time: a query for `validFrom = time AND key IN keys`, one per group, reads
 * just the latest rows. The groups are few, since a reading writes all its
 * rows at one time. Newest first.
 */
export function keysByValidFrom<Key>(
  newest: { key: Key; validFrom: Date | null }[],
) {
  const groups = new Map<number, Key[]>();
  for (const { key, validFrom } of newest) {
    if (validFrom === null) continue;
    const keys = groups.get(+validFrom);
    if (keys) keys.push(key);
    else groups.set(+validFrom, [key]);
  }
  return [...groups]
    .sort(([a], [b]) => b - a)
    .map(([time, keys]) => ({ validFrom: new Date(time), keys }));
}
