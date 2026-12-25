import type { ReferenceId } from "./missingReferences";
import {
  delegateOf,
  findMissingIds,
  nullMissingReferences,
  referenceColumns,
} from "./missingReferences";
import { fetchSdeRecord } from "./sdeHttp";
import {
  toCategoryRow,
  toConstellationRow,
  toGroupRow,
  toRegionRow,
  toSolarSystemRow,
  toTypeRow,
} from "./sdeRows";

type SdeRow = Record<string, unknown>;

/** Per table: its SDE file, and how a record of it becomes a row. */
const STATIC_TABLES: Record<
  string,
  { file: string; toRow: (record: SdeRow, id: number) => object } | undefined
> = {
  Type: { file: "types", toRow: toTypeRow },
  Group: { file: "groups", toRow: toGroupRow },
  Category: { file: "categories", toRow: toCategoryRow },
  SolarSystem: { file: "mapSolarSystems", toRow: toSolarSystemRow },
  Constellation: { file: "mapConstellations", toRow: toConstellationRow },
  Region: { file: "mapRegions", toRow: toRegionRow },
};

export const isStaticTable = (table: string) => table in STATIC_TABLES;

/**
 * Creates the types or map rows missing among `ids`, one SDE record at a time,
 * for the jobs that poll ESI: something new in game can reach them before the
 * SDE ingest that follows the patch. What a row needs is created with it; a
 * nullable reference to a row we do not have stays null until that ingest.
 *
 * Returns the ids the SDE does not have.
 */
export async function ensureStaticRows(
  table: string,
  ids: Iterable<ReferenceId>,
): Promise<Set<ReferenceId>> {
  const source = STATIC_TABLES[table];
  if (!source) throw new Error(`${table} rows cannot be created one by one`);
  const { file, toRow } = source;
  const missing = await findMissingIds(table, ids);
  const rows: SdeRow[] = [];
  for (const id of missing) {
    const record = await fetchSdeRecord(file, Number(id)); // NOSONAR: a handful at most, one request at a time
    if (!record) continue;
    rows.push(toRow(record, Number(id)) as SdeRow);
    missing.delete(id);
  }
  if (rows.length > 0) {
    for (const { column, target, required } of referenceColumns(table)) {
      if (!required) continue;
      const parents = rows.map((row) => row[column] as number);
      await ensureStaticRows(target, parents); // NOSONAR: parents in order
    }
    console.log(`Creating ${rows.length} missing ${table} rows from the SDE`);
    await delegateOf(table).createMany({
      data: await nullMissingReferences(table, rows),
      skipDuplicates: true,
    });
  }
  return missing;
}
