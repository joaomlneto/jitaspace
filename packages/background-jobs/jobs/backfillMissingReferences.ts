import { TABLES } from "@jitaspace/db/prisma/references";

import type {
  ReferenceColumn,
  ReferenceId,
} from "../helpers/missingReferences.ts";
import { defineJob, SDE_INGEST_MACHINE } from "../core";
import { prisma, Prisma } from "../db";
import { idFieldOf, referenceColumns } from "../helpers/missingReferences.ts";
import { fillReferences, jobFilling } from "../helpers/references.ts";
import { createPlaceholderTypes } from "../helpers/staticReferences.ts";

export interface BackfillMissingReferencesEventPayload {
  data: Record<string, never>;
}

/** Ids asked of ESI at a time: an interrupted run keeps the batches it stored. */
const ESI_BATCH_SIZE = 200;

/** Quoted: every name comes from the schema, never from input. */
const identifier = (name: string) => Prisma.raw(`"${name}"`);

/**
 * `Table.column` of every foreign key all rows are known to meet. One added as
 * NOT VALID only checks new rows until it is validated, so it does not count.
 */
const enforcedColumns = async () =>
  new Set(
    (
      await prisma.$queryRaw<{ column: string }[]>`
        SELECT child.relname || '.' || att.attname AS "column"
        FROM pg_constraint con
        JOIN pg_class child ON child.oid = con.conrelid
        JOIN pg_attribute att
          ON att.attrelid = con.conrelid AND att.attnum = con.conkey[1]
        WHERE con.contype = 'f' AND con.convalidated
          AND con.connamespace = 'public'::regnamespace
      `
    ).map((row) => row.column),
  );

const findOrphanedIds = async (
  table: string,
  column: string,
  target: string,
) => {
  const child = identifier(column);
  const parent = identifier(idFieldOf(target));
  const rows = await prisma.$queryRaw<{ id: ReferenceId }[]>`
    SELECT DISTINCT child.${child} AS id
    FROM ${identifier(table)} child
    WHERE child.${child} IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM ${identifier(target)} parent
      WHERE parent.${parent} = child.${child}
    )
  `;
  return rows.map((row) => row.id);
};

/** Creates the rows a column's orphaned ids name; returns the ids it could not. */
async function fillOrphans(
  { target, required }: ReferenceColumn,
  ids: ReferenceId[],
): Promise<ReferenceId[]> {
  // A job fills its whole table, so its ids go in one call.
  const batchSize = (await jobFilling(target)) ? ids.length : ESI_BATCH_SIZE;
  const missing: ReferenceId[] = [];
  for (let i = 0; i < ids.length; i += batchSize) {
    const batch = ids.slice(i, i + batchSize);
    missing.push(...(await fillReferences(target, batch))); // NOSONAR: ESI is asked for one batch at a time
  }
  if (target === "Type" && required) {
    await createPlaceholderTypes(missing);
    return [];
  }
  return missing;
}

/**
 * Creates every row that something in the database points at but that is not
 * there, so that `pnpm db:push` can add the foreign keys. The ingests do this
 * for what they write; this covers what was stored before they did. Columns the
 * database already enforces are skipped, so once the keys are in it does nothing.
 *
 * Ids that exist nowhere are returned as `unresolved`: their foreign key cannot
 * be validated until the rows holding them are corrected. A type is the
 * exception: a row that requires one gets a placeholder to point at. Filling an SDE table
 * runs its whole ingest, which updates the rows already there too.
 */
export const backfillMissingReferences = defineJob<
  BackfillMissingReferencesEventPayload["data"]
>({
  id: "backfill-missing-references",
  name: "Backfill missing references",
  description:
    "Create the rows other rows point at but that are missing, from the SDE or ESI, so the foreign keys can be added",
  trigger: { type: "event" },
  singleton: true,
  // It can run any of the SDE ingests, so it needs the machine they get.
  machine: SDE_INGEST_MACHINE,
  maxDurationSeconds: 6 * 60 * 60,
  handler: async (ctx) => {
    const enforced = await enforcedColumns();
    const created: Record<string, number> = {};
    const unresolved: Record<string, ReferenceId[]> = {};

    for (const table of Object.keys(TABLES)) {
      for (const reference of referenceColumns(table)) {
        const { column, target } = reference;
        const name = `${table}.${column}`;
        if (enforced.has(name)) continue;
        const orphaned = await findOrphanedIds(table, column, target); // NOSONAR: each step fills rows the next one checks
        if (orphaned.length === 0) continue;

        ctx.logger.info(`${name} points at missing rows`, {
          target,
          count: orphaned.length,
        });
        const missing = await fillOrphans(reference, orphaned); // NOSONAR: each step fills rows the next one checks
        created[name] = orphaned.length - missing.length;
        if (missing.length > 0) unresolved[name] = missing;
      }
    }

    if (Object.keys(unresolved).length > 0) {
      ctx.logger.warn("Some ids exist nowhere", unresolved);
    }
    return { stats: { created }, unresolved };
  },
});
