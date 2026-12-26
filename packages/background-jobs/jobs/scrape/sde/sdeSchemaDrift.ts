/**
 * Field-level drift detection for the SDE, from the JSON Schemas CCP publishes
 * for every table at `https://sde.evetech.net/tranquility/<release>/<table>.schema.json`.
 *
 * The ingest only notices a change CCP makes to the SDE when that change
 * breaks it. A removed file or a missing required field throws; a new file is
 * caught by the file-level check in `ingest-sde-all`. A new FIELD in a file we
 * already read is silent: the job simply never looks at it. That is how the
 * November 2026 `militaryCampaigns.annotations` keys arrived unannounced.
 *
 * So `check-sde-schema` flattens every table's schema into field paths and
 * compares them with `@jitaspace/sde-client`'s `openapi.json`, which holds the
 * same schemas as of the build it was last downloaded from. Refresh that file
 * (`pnpm --filter @jitaspace/sde-client download-schema`) once a reported
 * change has been dealt with.
 *
 * Pure and dependency-free, so it is unit-testable without loading the job
 * runtime. The fetching is injected.
 */

/** The subset of JSON Schema CCP's generator emits. */
export interface SdeJsonSchema {
  type?: string | string[];
  format?: string;
  $ref?: string;
  properties?: Record<string, SdeJsonSchema>;
  required?: string[];
  items?: SdeJsonSchema;
  enum?: unknown[];
  $defs?: Record<string, SdeJsonSchema>;
}

/**
 * One table's shape: field path → signature. Paths use `.` for object
 * properties and `[]` for array items (`levels[].certificateIDs[]`). A
 * signature is the JSON type, then `/format` and the sorted `enum(...)` values
 * where the schema has them, and a trailing `?` when the field is optional.
 */
export type SdeTableShape = Record<string, string>;

/** The schemas of one SDE build. */
export interface SdeSchemaSnapshot {
  buildNumber: number;
  /** Its sde.evetech.net release id, e.g. `20261217T111834Z`. */
  release: string;
  /** Every data table, keyed by its SDE name (the YAML file name without `.yaml`). */
  tables: Record<string, SdeTableShape>;
}

/**
 * Code-point order, as a bare `sort()` gives. Not `localeCompare`, so a report
 * reads the same whatever the locale.
 */
const byCodePoint = (a: string, b: string): number => {
  if (a === b) return 0;
  return a < b ? -1 : 1;
};

/** Orders `[key, value]` entries by key. */
const byKey = ([a]: [string, unknown], [b]: [string, unknown]) =>
  byCodePoint(a, b);

/** The definition a `$ref` names: `Localized` for `#/$defs/Localized`. */
const refName = (ref: string) => ref.slice(ref.lastIndexOf("/") + 1);

function typeOf(node: SdeJsonSchema): string {
  if (Array.isArray(node.type)) return node.type.join("|");
  if (node.type) return node.type;
  return node.properties ? "object" : "unknown";
}

function signature(node: SdeJsonSchema, optional: boolean): string {
  const type = typeOf(node);
  let sig = node.format ? `${type}/${node.format}` : type;
  if (node.enum) {
    const values = node.enum.map(String).sort(byCodePoint);
    sig += ` enum(${values.join("|")})`;
  }
  return optional ? `${sig}?` : sig;
}

/**
 * Flatten one table's record schema into its field paths. `defs` holds the
 * definitions its `$ref`s name: the schema's own `$defs` as CCP publishes it.
 */
export function flattenTableSchema(
  schema: SdeJsonSchema,
  defs: Record<string, SdeJsonSchema> = schema.$defs ?? {},
): SdeTableShape {
  const shape: SdeTableShape = {};

  const walk = (
    raw: SdeJsonSchema,
    path: string,
    optional: boolean,
    // The $defs being expanded on the way down, so a self-referencing type
    // ends the walk instead of recursing forever. CCP's schemas have none
    // today; this only keeps a future one from hanging the job.
    expanding: readonly string[],
  ): void => {
    let node = raw;
    let chain = expanding;
    if (raw.$ref) {
      const name = refName(raw.$ref);
      const target = defs[name];
      if (!target || expanding.includes(name)) {
        shape[path] = optional ? "ref?" : "ref";
        return;
      }
      node = target;
      chain = [...expanding, name];
    }

    if (path !== "") shape[path] = signature(node, optional);

    if (node.properties) {
      const required = new Set(node.required ?? []);
      for (const [key, child] of Object.entries(node.properties)) {
        walk(child, path ? `${path}.${key}` : key, !required.has(key), chain);
      }
    } else if (node.items) {
      walk(node.items, `${path}[]`, false, chain);
    }
  };

  walk(schema, "", false, []);
  return Object.fromEntries(Object.entries(shape).sort(byKey));
}

/** The parts of `@jitaspace/sde-client`'s `openapi.json` this reads. */
export interface SdeOpenApi {
  info: { version: string; "x-sde-release": string };
  /** One per table: `/types/{typeID}.json`. */
  paths: Record<
    string,
    {
      get: {
        responses: {
          "200": {
            content: { "application/json": { schema: { $ref: string } } };
          };
        };
      };
    }
  >;
  components: { schemas: Record<string, SdeJsonSchema> };
}

/** Every table's shape, from `@jitaspace/sde-client`'s OpenAPI document. */
export function schemaFromOpenApi(spec: SdeOpenApi): SdeSchemaSnapshot {
  const { schemas } = spec.components;
  const tables: Record<string, SdeTableShape> = {};
  for (const [path, { get }] of Object.entries(spec.paths)) {
    const table = path.split("/")[1] ?? "";
    const { $ref } = get.responses["200"].content["application/json"].schema;
    const schema = schemas[refName($ref)];
    if (!schema) throw new Error(`openapi.json has no schema for ${path}`);
    tables[table] = flattenTableSchema(schema, schemas);
  }
  return {
    buildNumber: Number(spec.info.version),
    release: spec.info["x-sde-release"],
    tables,
  };
}

export interface SdeFieldChange {
  path: string;
  from: string;
  to: string;
}

export interface SdeTableDrift {
  table: string;
  /** `path: signature` for each new field. */
  added: string[];
  /** `path: signature` for each field that is gone. */
  removed: string[];
  /** Fields whose type, format, enum values or optionality changed. */
  changed: SdeFieldChange[];
}

export interface SdeSchemaDrift {
  addedTables: string[];
  removedTables: string[];
  changedTables: SdeTableDrift[];
}

const sortedKeys = (record: Record<string, unknown>) =>
  Object.keys(record).sort(byCodePoint);

/** Compare the live schema with the snapshot. */
export function diffSdeSchemas(
  snapshot: Record<string, SdeTableShape>,
  live: Record<string, SdeTableShape>,
): SdeSchemaDrift {
  const addedTables = sortedKeys(live).filter((table) => !(table in snapshot));
  const removedTables = sortedKeys(snapshot).filter(
    (table) => !(table in live),
  );
  const changedTables: SdeTableDrift[] = [];
  for (const table of sortedKeys(live)) {
    const before = snapshot[table];
    const after = live[table];
    if (!before || !after) continue;
    const added = sortedKeys(after)
      .filter((path) => !(path in before))
      .map((path) => `${path}: ${after[path]}`);
    const removed = sortedKeys(before)
      .filter((path) => !(path in after))
      .map((path) => `${path}: ${before[path]}`);
    const changed = sortedKeys(after).flatMap((path) => {
      const from = before[path];
      const to = after[path];
      return from !== undefined && to !== undefined && from !== to
        ? [{ path, from, to }]
        : [];
    });
    if (added.length + removed.length + changed.length > 0) {
      changedTables.push({ table, added, removed, changed });
    }
  }
  return { addedTables, removedTables, changedTables };
}

export const hasSchemaDrift = (drift: SdeSchemaDrift): boolean =>
  drift.addedTables.length + drift.removedTables.length > 0 ||
  drift.changedTables.length > 0;

/** One row of CCP's `_schemaChangelog` table. */
export interface SdeSchemaChangelogEntry {
  afterBuildNumber: number;
  date: string;
  tables: {
    table: string;
    change?: string;
    fields?: { field: string; change?: string; renamedFrom?: string }[];
  }[];
}

/** A changelog entry as readable notes, one per table or field it touches. */
export function changelogNotes(entry: SdeSchemaChangelogEntry): string[] {
  const notes: string[] = [];
  for (const { table, change, fields } of entry.tables) {
    if (change) notes.push(`${table}: ${change}`);
    for (const field of fields ?? []) {
      const what =
        field.change ??
        (field.renamedFrom ? `renamed from ${field.renamedFrom}` : "changed");
      notes.push(`${table}.${field.field}: ${what}`);
    }
  }
  return notes;
}

/**
 * The changelog entries the snapshot may not reflect. CCP dates an entry by the
 * build it comes after, so an entry for the snapshot's own build number is
 * included: it may describe the build after it.
 */
export const changelogSince = (
  entries: SdeSchemaChangelogEntry[],
  buildNumber: number,
): SdeSchemaChangelogEntry[] =>
  entries.filter((entry) => entry.afterBuildNumber >= buildNumber);

/** A release sde.evetech.net could serve: `latest`, or an id such as `20261217T111834Z`. */
export const isSdeRelease = (release: string): boolean =>
  release === "latest" || /^\d{8}T\d{6}Z$/.test(release);

/**
 * The sde.evetech.net release id for an SDE release date: `20261217T111834Z`
 * for `2026-12-17T11:18:34Z` (or `…34.000Z`, as a parsed `_sde.yaml` gives it).
 */
export function sdeReleaseId(releaseDate: string): string {
  return releaseDate.replace(/\.\d+Z$/, "Z").replace(/[-:]/g, "");
}

/** GETs a path under `https://sde.evetech.net/tranquility/`; null on a 404. */
export type FetchSdeText = (path: string) => Promise<string | null>;

export interface LiveSdeSchema extends SdeSchemaSnapshot {
  changelog: SdeSchemaChangelogEntry[];
}

interface SdeIndex {
  buildNumber: number;
  release: string;
  tables: Record<string, unknown>;
}

/** A release's index; null when sde.evetech.net does not serve the release. */
async function fetchSdeIndex(
  fetchText: FetchSdeText,
  release: string,
): Promise<SdeIndex | null> {
  if (!isSdeRelease(release)) {
    throw new Error(`Not an SDE release: ${JSON.stringify(release)}`);
  }
  const text = await fetchText(`${release}/`);
  if (text === null) return null;
  const index = JSON.parse(text) as SdeIndex;
  if (index.release === "latest" || !isSdeRelease(index.release)) {
    throw new Error(
      `SDE index names no release: ${JSON.stringify(index.release)}`,
    );
  }
  return index;
}

/**
 * Whether a release that was not served is worth asking for again, rather than
 * rotated out: it is newer than the current one, or has just become it. The
 * archive the ingest reads is on another host and can be out first.
 */
export async function isSdeReleasePending(
  fetchText: FetchSdeText,
  release: string,
): Promise<boolean> {
  const current = await fetchSdeIndex(fetchText, "latest");
  if (!current) throw new Error("sde.evetech.net serves no current release");
  // Release ids are timestamps, so they sort by age.
  return current.release <= release;
}

/**
 * Fetch and flatten every table schema of a release (`latest` for the
 * current one). Null when the release is not served: sde.evetech.net keeps only
 * the current and the previous one.
 */
export async function fetchLiveSdeSchema(
  fetchText: FetchSdeText,
  release = "latest",
  concurrency = 8,
): Promise<LiveSdeSchema | null> {
  const index = await fetchSdeIndex(fetchText, release);
  if (!index) return null;

  // `_changes` and `_schemaChangelog` are CCP's metadata about the release,
  // not SDE data, and the archive does not ship them.
  const names = Object.keys(index.tables)
    .filter((name) => !name.startsWith("_"))
    .sort(byCodePoint);
  const tables: Record<string, SdeTableShape> = {};
  const queue = [...names];
  const worker = async () => {
    for (let name = queue.shift(); name !== undefined; name = queue.shift()) {
      const text = await fetchText(`${index.release}/${name}.schema.json`);
      if (text === null) {
        throw new Error(
          `SDE release ${index.release} lists ${name} but serves no schema for it`,
        );
      }
      tables[name] = flattenTableSchema(JSON.parse(text) as SdeJsonSchema);
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));

  const changelogText = await fetchText(
    `${index.release}/_schemaChangelog.jsonl`,
  );
  const changelog = (changelogText ?? "")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as SdeSchemaChangelogEntry);

  return {
    buildNumber: index.buildNumber,
    release: index.release,
    tables: Object.fromEntries(Object.entries(tables).sort(byKey)),
    changelog,
  };
}
