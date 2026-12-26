import { TABLES } from "@jitaspace/db/prisma/references";

import type { SoftDeleteDelegate } from "./ingestSdeTable";
import { prisma } from "../db";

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

/** The foreign keys of `table`. */
export const referenceColumns = (table: string | undefined) =>
  Object.entries(TABLES[table ?? ""]?.references ?? {}).map(
    ([column, { table: target, required }]): ReferenceColumn => ({
      column,
      target,
      required,
    }),
  );

export function idFieldOf(table: string): string {
  const idField = TABLES[table]?.id;
  if (!idField) throw new Error(`${table} has no single-column primary key`);
  return idField;
}

/** The subset of `ids` with no row in `target`. */
export async function findMissingIds(
  target: string,
  ids: Iterable<ReferenceId>,
): Promise<Set<ReferenceId>> {
  const idField = idFieldOf(target);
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

/** The ids `rows` hold in `columns`, per table they point at (if any do). */
export function referencedIds(
  rows: readonly object[],
  columns: ReferenceColumn[],
) {
  const ids = new Map<string, Set<ReferenceId>>();
  for (const { column, target } of columns) {
    for (const row of rows) {
      const id = (row as AnyRow)[column] as ReferenceId | null | undefined;
      if (id == null) continue;
      const targetIds = ids.get(target);
      if (targetIds) targetIds.add(id);
      else ids.set(target, new Set([id]));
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
  for (const [target, ids] of referencedIds(rows, columns)) {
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
