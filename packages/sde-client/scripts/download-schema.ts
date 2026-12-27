/**
 * Refresh `openapi.json` and `src/tables.ts` from the live SDE: reads the
 * index of the current release, downloads every data table's record schema,
 * and assembles them (see `./openapi.ts`). Run it when CCP changes a table's
 * shape, then `pnpm kubb:generate` and review the diff.
 */
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { format, resolveConfig } from "prettier";

import type { SdeIndex, SdeRecordSchema } from "./openapi";
import {
  assembleOpenApi,
  isDataTable,
  renderTablesModule,
  SDE_SERVER_URL,
} from "./openapi";

const USER_AGENT = "JitaSpace (https://www.jita.space)";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const MAX_ATTEMPTS = 4;

/** GET a JSON file, retrying network errors, 429 and 5xx with backoff. */
async function getJson<T>(url: string, attempt = 1): Promise<T> {
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(60_000),
    });
    if (response.ok) return (await response.json()) as T;
    const retryable = response.status === 429 || response.status >= 500;
    if (!retryable || attempt >= MAX_ATTEMPTS) {
      throw new Error(`${url}: HTTP ${response.status}`);
    }
  } catch (error) {
    if (attempt >= MAX_ATTEMPTS) throw error;
  }
  await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
  return getJson<T>(url, attempt + 1);
}

const index = await getJson<SdeIndex>(`${SDE_SERVER_URL}/`);
const schemas: Record<string, SdeRecordSchema> = {};
await Promise.all(
  Object.entries(index.tables)
    .filter(([table]) => isDataTable(table))
    .map(async ([table, { record }]) => {
      if (!record?.schemaUrl) throw new Error(`Table ${table} has no schema`);
      schemas[table] = await getJson<SdeRecordSchema>(record.schemaUrl);
    }),
);

const { document, tables } = assembleOpenApi(index, schemas);
await writeFile(
  path.join(root, "openapi.json"),
  `${JSON.stringify(document, null, 2)}\n`,
);

const tablesPath = path.join(root, "src", "tables.ts");
const prettierConfig = await resolveConfig(tablesPath);
await writeFile(
  tablesPath,
  await format(renderTablesModule(tables, index.buildNumber), {
    ...prettierConfig,
    filepath: tablesPath,
  }),
);

// The index comes from the network: print only the characters a build number
// and release can hold.
const printable = (value: unknown) => String(value).replaceAll(/[^\w.-]/g, "");
console.log(
  `SDE build ${printable(index.buildNumber)} (${printable(index.release)}): ${tables.length} tables`,
);
