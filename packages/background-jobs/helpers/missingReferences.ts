import type { SoftDeleteDelegate } from "./ingestSdeTable";
import { prisma } from "../db";
import { REFERENCES, referenceTarget } from "./referenceMap";

export type ReferenceId = number | string;
type AnyRow = Record<string, unknown>;

export interface ReferenceColumn {
  column: string;
  target: string;
  required: boolean;
}

/** Ids per query: PostgreSQL takes at most 65,535 parameters a statement. */
const IDS_PER_QUERY = 30_000;

export function delegateOf(table: string): SoftDeleteDelegate {
  const name = table.charAt(0).toLowerCase() + table.slice(1);
  const delegate = (prisma as unknown as Record<string, SoftDeleteDelegate>)[
    name
  ];
  if (!delegate) throw new Error(`There is no ${table} table`);
  return delegate;
}

/** The foreign keys of `table`; none for a table REFERENCES does not list. */
export const referenceColumns = (table: string | undefined) =>
  Object.entries(REFERENCES[table ?? ""] ?? {}).map(
    ([column, target]): ReferenceColumn => ({
      column,
      target: target.replace("?", ""),
      required: !target.endsWith("?"),
    }),
  );

/** The subset of `ids` with no row in `target`. */
export async function findMissingIds(
  target: string,
  ids: Iterable<ReferenceId>,
): Promise<Set<ReferenceId>> {
  const { idField } = referenceTarget(target);
  const missing = new Set(ids);
  const wanted = [...missing];
  for (let i = 0; i < wanted.length; i += IDS_PER_QUERY) {
    const found = await delegateOf(target).findMany({
      select: { [idField]: true },
      where: { [idField]: { in: wanted.slice(i, i + IDS_PER_QUERY) } },
    });
    for (const row of found) missing.delete(row[idField] as ReferenceId);
  }
  return missing;
}

/** The ids `rows` hold in `columns`, per table they point at. */
export function referencedIds(rows: AnyRow[], columns: ReferenceColumn[]) {
  const ids = new Map<string, Set<ReferenceId>>();
  for (const { column, target } of columns) {
    let targetIds = ids.get(target);
    if (!targetIds) ids.set(target, (targetIds = new Set()));
    for (const row of rows) {
      const id = row[column] as ReferenceId | null | undefined;
      if (id != null) targetIds.add(id);
    }
  }
  return ids;
}

/**
 * `rows` with every nullable reference to a row that does not exist (yet) set
 * to null. For rows written ahead of the ingest that will complete them.
 */
export async function nullMissingReferences<Row extends object>(
  table: string,
  rows: Row[],
): Promise<Row[]> {
  const columns = referenceColumns(table).filter((c) => !c.required);
  const missing = new Map<string, Set<ReferenceId>>();
  for (const [target, ids] of referencedIds(rows as AnyRow[], columns)) {
    missing.set(target, await findMissingIds(target, ids));
  }
  return rows.map((row) => {
    const copy = { ...row } as AnyRow;
    for (const { column, target } of columns) {
      if (missing.get(target)?.has(copy[column] as ReferenceId)) {
        copy[column] = null;
      }
    }
    return copy as Row;
  });
}
