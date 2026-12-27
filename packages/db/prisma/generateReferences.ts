/**
 * Prisma generator that writes `references.ts`: every table's primary key and
 * foreign keys, as schema.prisma declares them. The generated client leaves out
 * which column holds a relation, and code that has to know reads it from here
 * instead of listing the keys again.
 */
import { writeFile } from "node:fs/promises";
import generatorHelper from "@prisma/generator-helper";

generatorHelper.generatorHandler({
  onManifest: () => ({
    prettyName: "table references",
    defaultOutput: "references.ts",
  }),
  onGenerate: async ({ dmmf, generator }) => {
    const tables = dmmf.datamodel.models.map(({ name, fields }) => {
      const references = fields.flatMap(
        ({ type, relationFromFields: columns }) => {
          // None on the other side of a relation, and a key of several columns
          // names no single id that could be looked up.
          const [column] = columns?.length === 1 ? columns : [];
          if (!column) return [];
          const required = fields.find((f) => f.name === column)?.isRequired;
          return [[column, { table: type, required }]] as const;
        },
      );
      return [
        name,
        {
          // Null for a key of several columns: nothing can point at it.
          id: fields.find((field) => field.isId)?.name ?? null,
          references: Object.fromEntries(references),
        },
      ] as const;
    });
    const output = generator.output?.value;
    if (!output) throw new Error("No output for the references");
    await writeFile(
      output,
      `/* eslint-disable */
// Generated from schema.prisma by generateReferences.ts. Do not edit.

export interface TableReferences {
  /** The primary key, or null when it has several columns. */
  id: string | null;
  /** Foreign key column → the table it points at. Single-column keys only. */
  references: Record<string, { table: string; required: boolean }>;
}

export const TABLES: Record<string, TableReferences> = ${JSON.stringify(Object.fromEntries(tables), null, 2)};
`,
    );
  },
});
