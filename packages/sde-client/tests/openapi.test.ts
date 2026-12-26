import { describe, expect, it } from "@jest/globals";

import type { SdeIndex, SdeRecordSchema } from "../scripts/openapi";
import {
  assembleOpenApi,
  renderTablesModule,
  SDE_SERVER_URL,
} from "../scripts/openapi";

const localized = {
  type: "object",
  properties: { en: { type: "string" }, de: { type: "string" } },
  required: ["en"],
};

const index = (...tables: string[]): SdeIndex => ({
  buildNumber: 42,
  release: "20261217T111834Z",
  tables: Object.fromEntries(tables.map((table) => [table, {}])),
});

const typesSchema: SdeRecordSchema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  "x-sde-key": "typeID",
  type: "object",
  properties: {
    typeID: { type: "integer", format: "int32" },
    name: { $ref: "#/$defs/Localized" },
    activity: { $ref: "#/$defs/Activity" },
  },
  required: ["typeID", "name"],
  $defs: {
    Localized: localized,
    Activity: { type: "object", properties: { time: { type: "integer" } } },
  },
};

const groupsSchema: SdeRecordSchema = {
  "x-sde-key": "groupID",
  type: "object",
  properties: {
    groupID: { type: "integer", format: "int32" },
    name: { $ref: "#/$defs/Localized" },
    activities: { type: "array", items: { $ref: "#/$defs/Activity" } },
  },
  $defs: {
    Localized: localized,
    Activity: { type: "object", properties: { level: { type: "integer" } } },
  },
};

const languagesSchema: SdeRecordSchema = {
  "x-sde-key": "language",
  type: "object",
  properties: { language: { type: "string" } },
};

const schemaOf = (
  document: Record<string, unknown>,
  name: string,
): Record<string, unknown> | undefined =>
  (document.components as { schemas: Record<string, Record<string, unknown>> })
    .schemas[name];

describe("assembleOpenApi", () => {
  const { document, tables } = assembleOpenApi(
    index("types", "groups", "translationLanguages", "_sde"),
    {
      types: typesSchema,
      groups: groupsSchema,
      translationLanguages: languagesSchema,
    },
  );

  it("describes the current release on SDE's own server", () => {
    expect(document).toMatchObject({
      openapi: "3.1.0",
      info: { version: "42", "x-sde-release": "20261217T111834Z" },
      servers: [{ url: SDE_SERVER_URL }],
    });
  });

  it("gives each data table one GET path, keyed by its key field", () => {
    expect(Object.keys(document.paths as object).sort()).toEqual([
      "/groups/{groupID}.json",
      "/translationLanguages/{language}.json",
      "/types/{typeID}.json",
    ]);
    expect(
      (document.paths as Record<string, unknown>)["/types/{typeID}.json"],
    ).toMatchObject({
      get: {
        operationId: "getTypesRecord",
        parameters: [
          {
            name: "typeID",
            in: "path",
            required: true,
            schema: { type: "integer", format: "int32" },
          },
        ],
        responses: {
          "200": {
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/TypesRecord" },
              },
            },
          },
        },
      },
    });
  });

  it("leaves out the tables that describe the SDE itself", () => {
    expect(tables.map(({ table }) => table)).not.toContain("_sde");
  });

  it("types a string key as a string", () => {
    expect(
      tables.find(({ table }) => table === "translationLanguages"),
    ).toEqual({
      table: "translationLanguages",
      keyField: "language",
      stringKey: true,
      schemaName: "TranslationLanguagesRecord",
      operationId: "getTranslationLanguagesRecord",
    });
  });

  it("shares a definition every table agrees on, under its own name", () => {
    expect(schemaOf(document, "Localized")).toEqual(localized);
    expect(schemaOf(document, "TypesRecord")).toMatchObject({
      properties: { name: { $ref: "#/components/schemas/Localized" } },
    });
  });

  it("prefixes a definition that differs between tables with the table", () => {
    expect(schemaOf(document, "Activity")).toBeUndefined();
    expect(schemaOf(document, "TypesActivity")).toEqual(
      typesSchema.$defs?.Activity,
    );
    expect(schemaOf(document, "GroupsRecord")).toMatchObject({
      properties: {
        activities: {
          items: { $ref: "#/components/schemas/GroupsActivity" },
        },
      },
    });
  });

  it("drops the dialect and the moved definitions from each record", () => {
    const record = schemaOf(document, "TypesRecord");
    expect(record).not.toHaveProperty("$schema");
    expect(record).not.toHaveProperty("$defs");
    expect(record).toMatchObject({
      "x-sde-key": "typeID",
      required: ["typeID", "name"],
    });
  });

  it("refuses a table without a schema, so none is dropped silently", () => {
    expect(() =>
      assembleOpenApi(index("types", "groups"), { types: typesSchema }),
    ).toThrow("No record schema for table groups");
  });

  it("refuses references it cannot resolve", () => {
    const dangling: SdeRecordSchema = {
      "x-sde-key": "id",
      properties: { id: { type: "integer" }, x: { $ref: "#/$defs/Nope" } },
    };
    expect(() => assembleOpenApi(index("t"), { t: dangling })).toThrow(
      "Dangling $ref #/$defs/Nope",
    );
    const remote: SdeRecordSchema = {
      "x-sde-key": "id",
      properties: { id: { $ref: "other.json#/x" } },
    };
    expect(() => assembleOpenApi(index("t"), { t: remote })).toThrow(
      "only #/$defs/ is handled",
    );
  });

  it("refuses a key field the record does not have", () => {
    const keyless: SdeRecordSchema = {
      "x-sde-key": "id",
      properties: { other: { type: "integer" } },
    };
    expect(() => assembleOpenApi(index("t"), { t: keyless })).toThrow(
      "key field id is not a property",
    );
  });

  it("refuses two different schemas under one name", () => {
    // A table definition named like another table's record.
    const clashing: SdeRecordSchema = {
      "x-sde-key": "id",
      properties: { id: { type: "integer" } },
      $defs: { TypesRecord: { type: "string" } },
    };
    expect(() =>
      assembleOpenApi(index("types", "clash"), {
        types: typesSchema,
        clash: clashing,
      }),
    ).toThrow("Two different schemas would be named TypesRecord");
  });
});

describe("renderTablesModule", () => {
  const { tables } = assembleOpenApi(index("types", "translationLanguages"), {
    types: typesSchema,
    translationLanguages: languagesSchema,
  });
  const source = renderTablesModule(tables, 42);

  it("maps each table to its record type, key type and key field", () => {
    expect(source).toContain("from SDE build 42");
    expect(source).toContain("  TypesRecord,");
    expect(source).toContain('  "types",');
    expect(source).toContain("  types: TypesRecord;");
    expect(source).toContain("  types: number;");
    expect(source).toContain("  translationLanguages: string;");
    expect(source).toContain('  types: "typeID",');
  });
});
