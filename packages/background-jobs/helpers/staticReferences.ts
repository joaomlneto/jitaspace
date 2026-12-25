import type { ReferenceId } from "./missingReferences";
import {
  delegateOf,
  findMissingIds,
  referenceColumns,
} from "./missingReferences";
import { enString, requiredBoolean, requiredNumber } from "./sdeFields";
import { fetchSdeRecord } from "./sdeHttp";

type SdeRow = Record<string, unknown>;

/** Per table: its SDE file, and the columns a row cannot be created without. */
const STATIC_TABLES: Record<
  string,
  { file: string; toRow: (record: SdeRow) => SdeRow }
> = {
  Type: {
    file: "types",
    toRow: (record) => ({
      description: enString(record.description) ?? "",
      groupId: requiredNumber(record.groupID),
      published: requiredBoolean(record.published),
    }),
  },
  Group: {
    file: "groups",
    toRow: (record) => ({
      categoryId: requiredNumber(record.categoryID),
      published: requiredBoolean(record.published),
    }),
  },
  Category: {
    file: "categories",
    toRow: (record) => ({ published: requiredBoolean(record.published) }),
  },
  SolarSystem: {
    file: "mapSolarSystems",
    toRow: (record) => ({
      constellationId: requiredNumber(record.constellationID),
      securityStatus: requiredNumber(record.securityStatus),
    }),
  },
  Constellation: {
    file: "mapConstellations",
    toRow: (record) => ({ regionId: requiredNumber(record.regionID) }),
  },
  Region: { file: "mapRegions", toRow: () => ({}) },
};

/**
 * Creates the types or map rows missing among `ids`, one SDE record at a time,
 * for the jobs that poll ESI: something new in game can reach them before the
 * SDE ingest that follows the patch. Only the required columns are set; that
 * ingest completes the row. The SDE ingests themselves use `writeWithReferences`.
 *
 * Returns the ids the SDE does not have.
 */
export async function ensureStaticRows(
  table: string,
  ids: Iterable<number>,
): Promise<Set<ReferenceId>> {
  const source = STATIC_TABLES[table];
  if (!source) throw new Error(`${table} rows cannot be created one by one`);
  const { file, toRow } = source;
  const idField = `${table.charAt(0).toLowerCase()}${table.slice(1)}Id`;
  const missing = await findMissingIds(table, ids);
  const rows: SdeRow[] = [];
  for (const id of missing) {
    const record = await fetchSdeRecord(file, Number(id)); // NOSONAR: a handful at most, one request at a time
    if (!record) continue;
    rows.push({
      [idField]: id,
      name: enString(record.name) ?? "",
      ...toRow(record),
      isDeleted: false,
    });
    missing.delete(id);
  }
  if (rows.length > 0) {
    for (const { column, target, required } of referenceColumns(table)) {
      if (!required) continue;
      const parents = rows.map((row) => row[column] as number);
      await ensureStaticRows(target, parents); // NOSONAR: parents in order
    }
    console.log(`Creating ${rows.length} missing ${table} rows from the SDE`);
    await delegateOf(table).createMany({ data: rows, skipDuplicates: true });
  }
  return missing;
}
