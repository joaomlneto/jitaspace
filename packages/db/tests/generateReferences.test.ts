import type generatorHelper from "@prisma/generator-helper";
import type { GeneratorOptions } from "@prisma/generator-helper";
import { beforeAll, expect, it, jest } from "@jest/globals";

type Handler = Parameters<typeof generatorHelper.generatorHandler>[0];

const writeFile = jest.fn((_path: string, _text: string) => Promise.resolve());
jest.mock("node:fs/promises", () => ({
  writeFile: (path: string, text: string) => writeFile(path, text),
}));

let handler: Handler;
jest.mock("@prisma/generator-helper", () => ({
  __esModule: true,
  default: {
    generatorHandler: (registered: Handler) => {
      handler = registered;
    },
  },
}));

beforeAll(async () => {
  await import("../prisma/generateReferences");
});

const column = (name: string, flags: object = {}) => ({
  name,
  type: "Int",
  isRequired: true,
  ...flags,
});
const relation = (type: string, relationFromFields: string[]) => ({
  name: type,
  type,
  relationFromFields,
});

const MODELS = [
  {
    name: "Ship",
    fields: [
      column("shipId", { isId: true }),
      column("groupId"),
      column("factionId", { isRequired: false }),
      relation("Group", ["groupId"]),
      relation("Faction", ["factionId"]),
      // The other side of a relation holds no column.
      relation("Fitting", []),
    ],
  },
  {
    name: "Fitting",
    fields: [
      column("shipId"),
      column("slot"),
      relation("Ship", ["shipId"]),
      relation("ShipSlot", ["shipId", "slot"]),
    ],
  },
];

const generate = (output: string | null) =>
  handler.onGenerate({
    dmmf: { datamodel: { models: MODELS } },
    generator: { output: output && { value: output } },
  } as unknown as GeneratorOptions);

it("writes each table's primary key and single-column foreign keys", async () => {
  await generate("/out/references.ts");

  const [path, text = ""] = writeFile.mock.calls[0] ?? [];
  expect(path).toBe("/out/references.ts");
  const json = /TABLES: [^=]+ = (.+);\n$/s.exec(text)?.[1] ?? "";
  expect(JSON.parse(json)).toEqual({
    Ship: {
      id: "shipId",
      references: {
        groupId: { table: "Group", required: true },
        factionId: { table: "Faction", required: false },
      },
    },
    Fitting: {
      id: null,
      references: { shipId: { table: "Ship", required: true } },
    },
  });
});

it("fails without somewhere to write to", async () => {
  await expect(generate(null)).rejects.toThrow("No output");
  expect(writeFile).not.toHaveBeenCalled();
});

it("writes to references.ts unless the schema says otherwise", () => {
  expect(handler.onManifest?.({} as never)).toMatchObject({
    defaultOutput: "references.ts",
  });
});
