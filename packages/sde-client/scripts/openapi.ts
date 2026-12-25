/**
 * Builds an OpenAPI 3.1 document for the SDE over HTTP from the JSON Schemas
 * CCP publishes with each table, so Kubb can generate a client for it.
 *
 * The SDE has no OpenAPI document of its own. What it does publish is, for
 * every table, a record URL template (`<table>/{key}.json`) and a JSON Schema
 * (draft 2020-12, which is OpenAPI 3.1's schema dialect) naming the key field
 * in `x-sde-key`. That is all an OpenAPI path needs, so this is a mechanical
 * translation and adds nothing of its own beyond names:
 *
 * - each table becomes one GET path, `/<table>/{<key field>}.json`, with
 *   operation `get<Table>Record` returning the schema `<Table>Record`;
 * - each schema's `$defs` move to `components.schemas`. A definition that is
 *   identical in every table that has it (`Localized`, in 54 tables) is shared
 *   under its own name; one that differs between tables is prefixed with the
 *   table's name (`DungeonsActivity`), so no table's shape is lost.
 *
 * Tables whose name starts with `_` (`_sde`, `_changes`, `_schemaChangelog`)
 * describe the SDE itself rather than EVE, and are left out.
 */

/** The parts of the SDE's `tranquility/latest/` index this reads. */
export interface SdeIndex {
  buildNumber: number;
  release: string;
  releaseDate?: string;
  tables: Record<string, { record?: { schemaUrl?: string } }>;
}

/** A table's record schema, as published. */
export interface SdeRecordSchema {
  "x-sde-key": string;
  properties: Record<string, JsonSchema>;
  $defs?: Record<string, JsonSchema>;
  [keyword: string]: unknown;
}

export type JsonSchema = Record<string, unknown>;

export interface SdeTableSpec {
  /** The table's name in the SDE (`types`, `mapSolarSystems`). */
  table: string;
  /** The record's key field (`typeID`). */
  keyField: string;
  /** Whether the key is a string rather than an integer. */
  stringKey: boolean;
  /** The component schema holding a record (`TypesRecord`). */
  schemaName: string;
  /** The generated operation, and so client function (`getTypesRecord`). */
  operationId: string;
}

export interface AssembledSpec {
  document: Record<string, unknown>;
  tables: SdeTableSpec[];
}

/** The base URL records are read from: the current release, via redirect. */
export const SDE_SERVER_URL = "https://sde.evetech.net/tranquility/latest";

export const pascalCase = (name: string) =>
  name.charAt(0).toUpperCase() + name.slice(1);

/** Whether a table describes EVE (and so gets a path) rather than the SDE. */
export const isDataTable = (table: string) => !table.startsWith("_");

const refPrefix = "#/$defs/";

/** A copy of `schema` with each local `$ref` pointed at its new component. */
function rewriteRefs(schema: unknown, rename: Map<string, string>): unknown {
  if (Array.isArray(schema)) {
    return schema.map((item) => rewriteRefs(item, rename));
  }
  if (typeof schema !== "object" || schema === null) return schema;
  const copy: Record<string, unknown> = {};
  for (const [keyword, value] of Object.entries(schema)) {
    if (keyword === "$ref" && typeof value === "string") {
      if (!value.startsWith(refPrefix)) {
        throw new Error(`Unexpected $ref ${value}: only #/$defs/ is handled`);
      }
      const target = rename.get(value.slice(refPrefix.length));
      if (target === undefined) throw new Error(`Dangling $ref ${value}`);
      copy[keyword] = `#/components/schemas/${target}`;
    } else {
      copy[keyword] = rewriteRefs(value, rename);
    }
  }
  return copy;
}

/** Order by code point, as `sort()` does, so the output never depends on a locale. */
const compareCodePoints = (a: string, b: string) => {
  if (a < b) return -1;
  return a > b ? 1 : 0;
};

const sortedEntries = <T>(record: Record<string, T>) =>
  Object.entries(record).sort(([a], [b]) => compareCodePoints(a, b));

/**
 * Every `$defs` name the tables use, with each table's definition of it. A
 * table in `tableNames` without a schema is an error, so a new table is never
 * dropped silently.
 */
function collectDefinitions(
  tableNames: readonly string[],
  schemas: Record<string, SdeRecordSchema>,
) {
  const definitions = new Map<string, Map<string, JsonSchema>>();
  for (const table of tableNames) {
    const schema = schemas[table];
    if (!schema) throw new Error(`No record schema for table ${table}`);
    for (const [name, definition] of sortedEntries(schema.$defs ?? {})) {
      const byTable = definitions.get(name) ?? new Map<string, JsonSchema>();
      byTable.set(table, definition);
      definitions.set(name, byTable);
    }
  }
  return definitions;
}

/** The GET operation serving one record of `table`. */
function recordPathItem(
  table: string,
  keyField: string,
  keySchema: JsonSchema,
  schemaName: string,
  operationId: string,
) {
  return {
    get: {
      operationId,
      summary: `One record of the ${table} table`,
      description: `The record of the SDE table \`${table}\` whose \`${keyField}\` is the one given. Unknown keys answer 404.`,
      tags: ["sde"],
      parameters: [
        {
          name: keyField,
          in: "path",
          required: true,
          schema:
            keySchema.type === "string"
              ? { type: "string" }
              : { type: "integer", format: keySchema.format ?? "int32" },
        },
      ],
      responses: {
        "200": {
          description: `The ${table} record`,
          content: {
            "application/json": {
              schema: { $ref: `#/components/schemas/${schemaName}` },
            },
          },
        },
        "404": { description: "The table has no record with this key" },
      },
    },
  };
}

/**
 * Assemble the OpenAPI document. `schemas` holds each data table's record
 * schema by table name; tables in `index` without one are an error, so a new
 * table is never dropped silently.
 */
export function assembleOpenApi(
  index: SdeIndex,
  schemas: Record<string, SdeRecordSchema>,
): AssembledSpec {
  const tableNames = Object.keys(index.tables)
    .filter(isDataTable)
    .sort(compareCodePoints);

  // Which tables define each $defs name, and whether they agree on it.
  const definitions = collectDefinitions(tableNames, schemas);
  const isShared = (name: string) =>
    new Set(
      [...(definitions.get(name)?.values() ?? [])].map((d) =>
        JSON.stringify(d),
      ),
    ).size === 1;

  const components: Record<string, unknown> = {};
  const paths: Record<string, unknown> = {};
  const tables: SdeTableSpec[] = [];

  const addComponent = (name: string, schema: unknown) => {
    const existing = components[name];
    if (
      existing !== undefined &&
      JSON.stringify(existing) !== JSON.stringify(schema)
    ) {
      throw new Error(`Two different schemas would be named ${name}`);
    }
    components[name] = schema;
  };

  for (const table of tableNames) {
    const schema = schemas[table];
    if (!schema) continue;
    const prefix = pascalCase(table);
    const rename = new Map<string, string>();
    for (const name of Object.keys(schema.$defs ?? {})) {
      rename.set(name, isShared(name) ? name : `${prefix}${name}`);
    }
    for (const [name, definition] of sortedEntries(schema.$defs ?? {})) {
      const target = rename.get(name);
      if (target !== undefined) {
        addComponent(target, rewriteRefs(definition, rename));
      }
    }

    const keyField = schema["x-sde-key"];
    const keySchema = schema.properties[keyField];
    if (!keySchema) {
      throw new Error(
        `Table ${table}: key field ${keyField} is not a property`,
      );
    }
    const stringKey = keySchema.type === "string";

    const { $schema: _dialect, $defs: _defs, ...record } = schema;
    const schemaName = `${prefix}Record`;
    addComponent(schemaName, rewriteRefs(record, rename));

    const operationId = `get${prefix}Record`;
    paths[`/${table}/{${keyField}}.json`] = recordPathItem(
      table,
      keyField,
      keySchema,
      schemaName,
      operationId,
    );
    tables.push({ table, keyField, stringKey, schemaName, operationId });
  }

  const document = {
    openapi: "3.1.0",
    info: {
      title: "EVE Online SDE over HTTP",
      description:
        "Assembled by @jitaspace/sde-client from the record schemas CCP publishes with each SDE table. See https://developers.eveonline.com/blog/the-sde-over-http-static-data-dynamically",
      version: `${index.buildNumber}`,
      "x-sde-release": index.release,
    },
    servers: [{ url: SDE_SERVER_URL }],
    paths,
    components: {
      schemas: Object.fromEntries(sortedEntries(components)),
    },
  };
  return { document, tables };
}

/**
 * The TypeScript module mapping each table to its generated record type, so
 * the generic `fetchSdeRecord(table, key)` is typed per table.
 */
export function renderTablesModule(
  tables: readonly SdeTableSpec[],
  buildNumber: number,
): string {
  const lines = [
    "/**",
    ` * Generated by scripts/download-schema.ts from SDE build ${buildNumber}.`,
    " * Do not edit: run `pnpm --filter @jitaspace/sde-client download-schema`.",
    " */",
    "",
    "import type {",
    ...tables.map(({ schemaName }) => `  ${schemaName},`),
    '} from "./generated";',
    "",
    "/** Every SDE table with a record per key, by its SDE name. */",
    "export const SDE_TABLES = [",
    ...tables.map(({ table }) => `  "${table}",`),
    "] as const;",
    "",
    "export type SdeTableName = (typeof SDE_TABLES)[number];",
    "",
    "/** A record of each table, as its published schema describes it. */",
    "export interface SdeRecords {",
    ...tables.map(({ table, schemaName }) => `  ${table}: ${schemaName};`),
    "}",
    "",
    "/** The type of each table's key. */",
    "export interface SdeKeys {",
    ...tables.map(
      ({ table, stringKey }) =>
        `  ${table}: ${stringKey ? "string" : "number"};`,
    ),
    "}",
    "",
    "/** The field of each table's records that holds its key. */",
    "export const SDE_KEY_FIELDS = {",
    ...tables.map(({ table, keyField }) => `  ${table}: "${keyField}",`),
    "} as const satisfies Record<SdeTableName, string>;",
    "",
  ];
  return lines.join("\n");
}
