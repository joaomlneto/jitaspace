import type { ReferenceId } from "../helpers/missingReferences.ts";
import { defineJob } from "../core";
import { prisma, Prisma } from "../db";
import { referenceColumns } from "../helpers/missingReferences.ts";
import { REFERENCES, referenceTarget } from "../helpers/referenceMap.ts";
import { fillReferences } from "../helpers/references.ts";

export interface BackfillMissingReferencesEventPayload {
  data: Record<string, never>;
}

/** Ids asked of ESI at a time: an interrupted run keeps the batches it stored. */
const ESI_BATCH_SIZE = 200;

/** Quoted: every name comes from REFERENCES, never from input. */
const identifier = (name: string) => Prisma.raw(`"${name}"`);

/** `Table.column` of every foreign key the database already enforces. */
const enforcedColumns = async () =>
  new Set(
    (
      await prisma.$queryRaw<{ column: string }[]>`
        SELECT child.relname || '.' || att.attname AS "column"
        FROM pg_constraint con
        JOIN pg_class child ON child.oid = con.conrelid
        JOIN pg_attribute att
          ON att.attrelid = con.conrelid AND att.attnum = con.conkey[1]
        WHERE con.contype = 'f' AND con.connamespace = 'public'::regnamespace
      `
    ).map((row) => row.column),
  );

const findOrphanedIds = async (
  table: string,
  column: string,
  target: string,
) => {
  const child = identifier(column);
  const parent = identifier(referenceTarget(target).idField);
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

/**
 * Creates every row that something in the database points at but that is not
 * there, so that `pnpm db:push` can add the foreign keys. The ingests do this
 * for what they write; this covers what was stored before they did. Columns the
 * database already enforces are skipped, so once the keys are in it does nothing.
 *
 * It only adds rows. Ids that exist nowhere are returned as `unresolved`: their
 * foreign key cannot be added until the rows holding them are corrected.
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
  machine: "medium-2x",
  maxDurationSeconds: 6 * 60 * 60,
  handler: async (ctx) => {
    const enforced = await enforcedColumns();
    const created: Record<string, number> = {};
    const unresolved: Record<string, ReferenceId[]> = {};

    for (const table of Object.keys(REFERENCES)) {
      for (const { column, target } of referenceColumns(table)) {
        const name = `${table}.${column}`;
        if (enforced.has(name)) continue;
        const orphaned = await findOrphanedIds(table, column, target); // NOSONAR: each step fills rows the next one checks
        if (orphaned.length === 0) continue;

        ctx.logger.info(`${name} points at missing rows`, {
          target,
          count: orphaned.length,
        });
        // A job fills its whole table, so its ids go in one call.
        const batchSize =
          "esi" in referenceTarget(target).filledBy
            ? ESI_BATCH_SIZE
            : orphaned.length;
        const missing: ReferenceId[] = [];
        for (let i = 0; i < orphaned.length; i += batchSize) {
          const batch = orphaned.slice(i, i + batchSize);
          missing.push(...(await fillReferences(target, batch))); // NOSONAR: ESI is asked for one batch at a time
        }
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
