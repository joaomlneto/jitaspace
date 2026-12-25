import { createCorpAndItsRefRecords } from "./createCorpAndItsRefs";
import { findMissingIds, referencedIds } from "./missingReferences";

/** Rows naming who holds or runs something in space. */
interface HolderRow {
  allianceId?: number | null;
  corporationId?: number | null;
  factionId?: number | null;
}

const COLUMNS = [
  { column: "allianceId", target: "Alliance", required: false },
  { column: "corporationId", target: "Corporation", required: false },
  { column: "factionId", target: "Faction", required: false },
];

/**
 * Creates the alliances, corporations and factions `rows` name that are not in
 * the database yet, so the rows can point at them. Ones EVE no longer shows are
 * stored with `isDeleted` = true.
 */
export async function ensureHolders(rows: readonly HolderRow[]) {
  const missing: Record<string, Set<number>> = {};
  for (const [target, ids] of referencedIds(rows as never[], COLUMNS)) {
    const absent = await findMissingIds(target, ids);
    if (absent.size > 0) missing[`missing${target}Ids`] = absent as Set<number>;
  }
  if (Object.keys(missing).length > 0) {
    await createCorpAndItsRefRecords(missing);
  }
}
