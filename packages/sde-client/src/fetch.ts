import type { SdeKeys, SdeRecords, SdeTableName } from "./tables";
import { SDE_ROOT_URL, sdeAxios } from "./client";

/**
 * One record of any SDE table, by its key: the generic form of the generated
 * `get<Table>Record` functions, for code that picks the table at run time. A
 * key the table does not have rejects with an axios error carrying status 404.
 */
export async function fetchSdeRecord<T extends SdeTableName>(
  table: T,
  key: SdeKeys[T],
  signal?: AbortSignal,
): Promise<SdeRecords[T]> {
  const response = await sdeAxios.get<SdeRecords[T]>(
    `/${table}/${encodeURIComponent(key)}.json`,
    { signal },
  );
  return response.data;
}

/**
 * Every record of an SDE table, from its JSON Lines file. For small tables:
 * the file holds every record in every language.
 */
export async function fetchSdeTable<T extends SdeTableName>(
  table: T,
  signal?: AbortSignal,
): Promise<SdeRecords[T][]> {
  const response = await sdeAxios.get<string>(`/${table}.jsonl`, {
    signal,
    responseType: "text",
  });
  return response.data
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as SdeRecords[T]);
}

/**
 * A path under {@link SDE_ROOT_URL}: segments of letters, digits, `_`, `-` and
 * `.`, never `..`, optionally ending in `/`. Anything else could reach outside
 * it.
 */
const SDE_PATH = /^(?!.*(?:^|\/)\.\.(?:\/|$))[\w.-]+(?:\/[\w.-]+)*\/?$/;

/**
 * Any file of the SDE over HTTP as text, by its path under
 * {@link SDE_ROOT_URL}: a release's index (`latest/`, `20261217T111834Z/`), a
 * table's JSON Schema (`20261217T111834Z/types.schema.json`) or the schema
 * changelog. For the files the typed functions do not cover, and for releases
 * other than the current one. A path that does not exist (or a release that
 * has rotated out) rejects with an axios error carrying status 404.
 */
export async function fetchSdeText(
  path: string,
  signal?: AbortSignal,
): Promise<string> {
  if (!SDE_PATH.test(path)) throw new Error(`Not an SDE path: ${path}`);
  const response = await sdeAxios.get<string>(`/${path}`, {
    baseURL: SDE_ROOT_URL,
    signal,
    responseType: "text",
  });
  return response.data;
}
