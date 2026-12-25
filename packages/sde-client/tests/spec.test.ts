import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "@jest/globals";

import { SDE_KEY_FIELDS, SDE_TABLES } from "../src/tables";

/**
 * The committed spec and `src/tables.ts` come out of one script run; these
 * catch one being regenerated or edited without the other.
 */
interface Spec {
  paths: Record<
    string,
    { get: { operationId: string; parameters: { name: string }[] } }
  >;
  components: { schemas: Record<string, unknown> };
}

const spec = JSON.parse(
  readFileSync(path.join(__dirname, "..", "swagger.json"), "utf8"),
) as Spec;

describe("the committed spec", () => {
  it("has a path for exactly the tables src/tables.ts lists", () => {
    const tables = Object.keys(spec.paths).map(
      (pathName) => pathName.split("/")[1],
    );
    expect(tables.sort()).toEqual([...SDE_TABLES].sort());
  });

  it("names each path's key as src/tables.ts does", () => {
    for (const table of SDE_TABLES) {
      const keyField = SDE_KEY_FIELDS[table];
      const operation = spec.paths[`/${table}/{${keyField}}.json`]?.get;
      expect(operation?.parameters.map(({ name }) => name)).toEqual([keyField]);
    }
  });

  it("covers the tables the web app reads", () => {
    expect(SDE_TABLES).toEqual(
      expect.arrayContaining([
        "types",
        "typeDogma",
        "groups",
        "categories",
        "mapRegions",
        "mapConstellations",
        "mapSolarSystems",
        "mapPlanets",
        "mapMoons",
        "mapStars",
        "mapStargates",
        "mapAsteroidBelts",
        "npcStations",
        "stationOperations",
        "planetSchematics",
        "races",
        "bloodlines",
        "ancestries",
        "factions",
        "graphics",
      ]),
    );
  });

  it("resolves every reference", () => {
    const refs = JSON.stringify(spec).matchAll(/"\$ref":"([^"]+)"/g);
    for (const [, ref] of refs) {
      expect(ref).toMatch(/^#\/components\/schemas\//);
      const name = ref?.slice("#/components/schemas/".length) ?? "";
      expect(spec.components.schemas).toHaveProperty([name]);
    }
  });
});
