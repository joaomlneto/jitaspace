import type { createCorpAndItsRefRecords } from "./createCorpAndItsRefs";
import type { ReferenceId } from "./missingReferences";
import {
  findMissingIds,
  referenceColumns,
  referencedIds,
} from "./missingReferences";
import { ensureStaticRows, isStaticTable } from "./staticReferences";

type MissingIds = Parameters<typeof createCorpAndItsRefRecords>[0];

/** The tables `createCorpAndItsRefRecords` fills, one row at a time. */
const CREATED_BY_ID: Record<string, keyof MissingIds | undefined> = {
  Alliance: "missingAllianceIds",
  Character: "missingCharacterIds",
  Corporation: "missingCorporationIds",
  Faction: "missingFactionIds",
};

export const isCreatedById = (table: string) => table in CREATED_BY_ID;

/**
 * Creates the rows of `target` missing among `ids`. Ones EVE no longer shows
 * are stored with `isDeleted` = true. Returns the ids that stay missing.
 */
export async function createById(
  target: string,
  ids: Iterable<ReferenceId>,
): Promise<Set<ReferenceId>> {
  const parameter = CREATED_BY_ID[target];
  if (!parameter) throw new Error(`Nothing is known to fill ${target}`);
  const missing = await findMissingIds(target, ids);
  if (missing.size === 0) return missing;
  console.log(`Creating ${missing.size} missing ${target} rows`);
  const { createCorpAndItsRefRecords } = await import("./createCorpAndItsRefs");
  await createCorpAndItsRefRecords({ [parameter]: missing });
  return findMissingIds(target, missing);
}

/**
 * Creates what `rows`, about to be written to `table`, point at and we do not
 * have, one row at a time: for the jobs that poll live data. Not for use inside
 * a transaction, since it can call ESI. The SDE ingests use
 * `writeWithReferences`, which fills whole tables.
 *
 * Returns the ids that exist nowhere, per table they point at.
 */
export async function ensureReferences(
  table: string,
  rows: readonly object[],
): Promise<Map<string, Set<ReferenceId>>> {
  const missing = new Map<string, Set<ReferenceId>>();
  for (const [target, ids] of referencedIds(rows, referenceColumns(table))) {
    missing.set(
      target,
      isStaticTable(target)
        ? await ensureStaticRows(target, ids)
        : await createById(target, ids),
    );
  }
  return missing;
}
