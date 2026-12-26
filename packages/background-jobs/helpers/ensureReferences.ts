import type { createCorpAndItsRefRecords } from "./createCorpAndItsRefs";
import type { ReferenceId } from "./missingReferences";
import {
  findMissingIds,
  referenceColumns,
  referencedIds,
} from "./missingReferences";
import { fetchSdeRecord } from "./sdeHttp";
import { ensureStaticRows, isStaticTable } from "./staticReferences";

type MissingIds = Parameters<typeof createCorpAndItsRefRecords>[0];

/** The tables `createCorpAndItsRefRecords` fills, one row at a time. */
const CREATED_BY_ID: Record<string, keyof MissingIds | undefined> = {
  Alliance: "missingAllianceIds",
  Character: "missingCharacterIds",
  Corporation: "missingCorporationIds",
  Faction: "missingFactionIds",
};

export const isCreatedById = (table: string) => table in CREATED_BY_ID;

/**
 * Creates the rows of `target` missing among `ids`. Ones EVE no longer shows
 * are stored with `isDeleted` = true. Returns the ids that stay missing.
 */
export async function createById(
  target: string,
  ids: Iterable<ReferenceId>,
): Promise<Set<ReferenceId>> {
  const parameter = CREATED_BY_ID[target];
  if (!parameter) throw new Error(`Nothing is known to fill ${target}`);
  const missing = await findMissingIds(target, ids);
  const creatable = new Set(missing);
  if (target === "Faction") {
    // Asked for one the SDE does not have, createCorpAndItsRefRecords would
    // look for it over and over, then throw.
    for (const id of missing) {
      if (!(await fetchSdeRecord("factions", Number(id)))) creatable.delete(id); // NOSONAR: a handful at most, one request at a time
    }
  }
  if (creatable.size === 0) return missing;
  console.log(`Creating ${creatable.size} missing ${target} rows`);
  const { createCorpAndItsRefRecords } = await import("./createCorpAndItsRefs");
  await createCorpAndItsRefRecords({ [parameter]: creatable });
  return findMissingIds(target, missing);
}

/** `withinMs` for the jobs that poll ESI every few minutes. */
export const POLL_REFERENCES_MS = 2 * 60_000;

/** Rejects when `work` takes longer than `ms`; `work` itself carries on. */
async function within<Result>(ms: number, work: Promise<Result>) {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Still creating missing rows after ${ms} ms`)),
      ms,
    );
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Creates what `rows`, about to be written to `table`, point at and we do not
 * have, one row at a time: for the jobs that poll live data. Not for use inside
 * a transaction, since it can call ESI. The SDE ingests use
 * `writeWithReferences`, which fills whole tables.
 *
 * Returns the ids that exist nowhere, per table they point at. An outage at
 * ESI is retried for hours, so a job that runs every few minutes gives up after
 * `withinMs`: this then throws, as it does for any other failure.
 */
export function ensureReferences(
  table: string,
  rows: readonly object[],
  { withinMs }: { withinMs?: number } = {},
): Promise<Map<string, Set<ReferenceId>>> {
  const work = ensureAll(table, rows);
  return withinMs === undefined ? work : within(withinMs, work);
}

async function ensureAll(
  table: string,
  rows: readonly object[],
): Promise<Map<string, Set<ReferenceId>>> {
  const missing = new Map<string, Set<ReferenceId>>();
  for (const [target, ids] of referencedIds(rows, referenceColumns(table))) {
    missing.set(
      target,
      isStaticTable(target)
        ? await ensureStaticRows(target, ids)
        : await createById(target, ids),
    );
  }
  return missing;
}
