import type { SdeKeys, SdeRecords, SdeTableName } from "./tables";
import { sdeAxios } from "./client";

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
