import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it, jest } from "@jest/globals";

import sdeOpenApi from "@jitaspace/sde-client/openapi.json";

import type {
  SdeJsonSchema,
  SdeSchemaChangelogEntry,
} from "../jobs/scrape/sde/sdeSchemaDrift";
import {
  changelogNotes,
  changelogSince,
  diffSdeSchemas,
  fetchLiveSdeSchema,
  flattenTableSchema,
  hasSchemaDrift,
  isSdeRelease,
  schemaFromOpenApi,
  sdeReleaseId,
} from "../jobs/scrape/sde/sdeSchemaDrift";

/** Trimmed from CCP's real `mapStargates` and `masteries` schemas. */
const stargates: SdeJsonSchema = {
  type: "object",
  properties: {
    stargateID: { type: "integer", format: "int32" },
    destination: { $ref: "#/$defs/Destination" },
    name: { $ref: "#/$defs/Localized" },
    levels: { type: "array", items: { $ref: "#/$defs/Level" } },
    func: { type: "string", enum: ["LocationModifier", "ItemModifier"] },
  },
  required: ["stargateID", "destination", "levels"],
  $defs: {
    Destination: {
      type: "object",
      properties: { solarSystemID: { type: "integer", format: "int32" } },
      required: ["solarSystemID"],
    },
    Localized: {
      type: "object",
      properties: { de: { type: "string" }, en: { type: "string" } },
      required: ["en"],
    },
    Level: {
      type: "object",
      properties: {
        certificateIDs: {
          type: "array",
          items: { type: "integer", format: "int32" },
        },
      },
      required: ["certificateIDs"],
    },
  },
};

describe("flattenTableSchema", () => {
  it("flattens properties, $refs and arrays into signed paths", () => {
    expect(flattenTableSchema(stargates)).toEqual({
      destination: "object",
      "destination.solarSystemID": "integer/int32",
      func: "string enum(ItemModifier|LocationModifier)?",
      levels: "array",
      "levels[]": "object",
      "levels[].certificateIDs": "array",
      "levels[].certificateIDs[]": "integer/int32",
      name: "object?",
      "name.de": "string?",
      "name.en": "string",
      stargateID: "integer/int32",
    });
  });

  it("stops at a self-referencing type instead of recursing forever", () => {
    const tree: SdeJsonSchema = {
      type: "object",
      properties: { root: { $ref: "#/$defs/Node" } },
      required: ["root"],
      $defs: {
        Node: {
          type: "object",
          properties: { child: { $ref: "#/$defs/Node" } },
        },
      },
    };
    expect(flattenTableSchema(tree)).toEqual({
      root: "object",
      "root.child": "ref?",
    });
  });
});

describe("diffSdeSchemas", () => {
  const snapshot = {
    types: { typeID: "integer/int32", mass: "number/double?" },
    agents: { agentID: "integer/int32" },
  };

  it("finds nothing when the schema is unchanged", () => {
    expect(hasSchemaDrift(diffSdeSchemas(snapshot, snapshot))).toBe(false);
  });

  it("reports added and removed tables and fields, and changed signatures", () => {
    const drift = diffSdeSchemas(snapshot, {
      types: {
        typeID: "integer/int32",
        mass: "number/double",
        techLevel: "integer/int32?",
      },
      typeLists: { typeListID: "integer/int32" },
    });
    expect(hasSchemaDrift(drift)).toBe(true);
    expect(drift).toEqual({
      addedTables: ["typeLists"],
      removedTables: ["agents"],
      changedTables: [
        {
          table: "types",
          added: ["techLevel: integer/int32?"],
          removed: [],
          // An optional field becoming required (or the reverse) matters: a
          // job reading it with `requiredNumber` starts throwing.
          changed: [
            { path: "mass", from: "number/double?", to: "number/double" },
          ],
        },
      ],
    });
  });
});

describe("CCP's schema changelog", () => {
  const entries: SdeSchemaChangelogEntry[] = [
    {
      afterBuildNumber: 3682781,
      date: "2026-11-11",
      tables: [
        {
          table: "militaryCampaigns",
          fields: [{ field: "annotations.uiIndex", change: "added field." }],
        },
      ],
    },
    {
      afterBuildNumber: 3693310,
      date: "2026-11-13",
      tables: [
        { table: "archetypes", change: "added." },
        {
          table: "dogmaEffects",
          fields: [{ field: "name", renamedFrom: "effectName" }],
        },
      ],
    },
  ];

  it("keeps the entries from the snapshot's build on", () => {
    expect(changelogSince(entries, 3693310).map((entry) => entry.date)).toEqual(
      ["2026-11-13"],
    );
  });

  it("renders an entry as one note per table and field", () => {
    expect(changelogNotes(entries[1]!)).toEqual([
      "archetypes: added.",
      "dogmaEffects.name: renamed from effectName",
    ]);
  });
});

describe("sdeReleaseId", () => {
  it.each([
    ["2026-12-17T11:18:34Z", "20261217T111834Z"],
    // A parsed `_sde.yaml` gives a Date, which the ingest stores as ISO.
    ["2026-12-17T11:18:34.000Z", "20261217T111834Z"],
  ])("maps %s to %s", (releaseDate, release) => {
    expect(sdeReleaseId(releaseDate)).toBe(release);
  });
});

describe("isSdeRelease", () => {
  it.each([
    ["latest", true],
    ["20261217T111834Z", true],
    ["2026-12-17T11:18:34Z", false],
    ["../latest", false],
    ["", false],
  ])("%j is %s", (release, expected) => {
    expect(isSdeRelease(release)).toBe(expected);
  });
});

describe("fetchLiveSdeSchema", () => {
  const files: Record<string, string> = {
    "latest/": JSON.stringify({
      buildNumber: 3857798,
      release: "20261217T111834Z",
      tables: { _sde: {}, _schemaChangelog: {}, mapStargates: {} },
    }),
    "20261217T111834Z/mapStargates.schema.json": JSON.stringify(stargates),
    "20261217T111834Z/_schemaChangelog.jsonl": `${JSON.stringify({
      afterBuildNumber: 1,
      date: "2025-09-16",
      tables: [],
    })}\n`,
  };
  const fetchText = jest.fn((file: string) =>
    Promise.resolve(files[file] ?? null),
  );

  it("reads every data table of the release, and CCP's changelog", async () => {
    const live = await fetchLiveSdeSchema(fetchText);

    expect(live?.buildNumber).toBe(3857798);
    expect(live?.release).toBe("20261217T111834Z");
    // CCP's `_`-prefixed metadata tables are not SDE data.
    expect(Object.keys(live?.tables ?? {})).toEqual(["mapStargates"]);
    expect(live?.tables.mapStargates).toEqual(flattenTableSchema(stargates));
    expect(live?.changelog).toHaveLength(1);
  });

  it("returns null for a release that is no longer served", async () => {
    await expect(
      fetchLiveSdeSchema(fetchText, "20200101T000000Z"),
    ).resolves.toBeNull();
  });

  it("refuses a release that is not an id before fetching anything", async () => {
    fetchText.mockClear();

    await expect(fetchLiveSdeSchema(fetchText, "../x")).rejects.toThrow(
      "Not an SDE release",
    );
    expect(fetchText).not.toHaveBeenCalled();
  });

  it("refuses an index that names no release", async () => {
    const odd = jest.fn((_file: string) =>
      Promise.resolve(
        JSON.stringify({ buildNumber: 1, release: "../x", tables: {} }),
      ),
    );

    await expect(fetchLiveSdeSchema(odd)).rejects.toThrow("names no release");
  });
});

describe("schemaFromOpenApi", () => {
  const baseline = schemaFromOpenApi(sdeOpenApi);
  // Read as text, as `sdeFileCoverage.test.ts` does: the sde-utils barrel does
  // not resolve under jest.
  const registered = [
    ...fs
      .readFileSync(
        path.join(
          __dirname,
          "..",
          "..",
          "sde-utils",
          "src",
          "sources",
          "sde.ts",
        ),
        "utf8",
      )
      .matchAll(/^\s*"(\w+)\.yaml":/gm),
  ].map((match) => match[1]!);

  it("covers exactly the tables the ingest registers", () => {
    // `_sde` is the archive's metadata, not a table with a schema. A table
    // added to the registry without refreshing openapi.json would be reported
    // as drift on every build, so the two move together.
    expect(Object.keys(baseline.tables).sort()).toEqual(
      registered.filter((name) => name !== "_sde").sort(),
    );
  });

  it("records the build it was taken from", () => {
    expect(baseline.buildNumber).toBeGreaterThan(0);
    expect(baseline.release).toMatch(/^\d{8}T\d{6}Z$/);
  });

  it("gives a table the shape its published schema gives", () => {
    const { $defs, ...record } = stargates;
    const spec = {
      info: { version: "3857798", "x-sde-release": "20261217T111834Z" },
      paths: {
        "/mapStargates/{stargateID}.json": {
          get: {
            responses: {
              "200": {
                content: {
                  "application/json": {
                    schema: { $ref: "#/components/schemas/MapStargatesRecord" },
                  },
                },
              },
            },
          },
        },
      },
      components: { schemas: { ...$defs, MapStargatesRecord: record } },
    };

    expect(schemaFromOpenApi(spec)).toEqual({
      buildNumber: 3857798,
      release: "20261217T111834Z",
      tables: { mapStargates: flattenTableSchema(stargates) },
    });
    expect(() =>
      schemaFromOpenApi({ ...spec, components: { schemas: {} } }),
    ).toThrow("no schema for /mapStargates/{stargateID}.json");
  });
});
