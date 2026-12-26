/**
 * Fan-out for the SDE ingests: a write first makes sure the rows it points at
 * exist, running whatever fills them when they do not, the way
 * `createCorpAndItsRefRecords` does for characters and corporations.
 *
 * Required references are filled before the write. Nullable ones are written as
 * null, filled, and then set by a second write, which is what makes cycles
 * (Faction ↔ SolarSystem) and self-references (Type → its variation parent)
 * possible in any order. The second writes wait until the outermost write is
 * done, so filling one table never waits on a table that is itself waiting.
 *
 * A run that dies in between leaves nulls behind, in tables a retry of the same
 * job may not touch. So the SDE counts as not fully ingested until the second
 * writes are done, and `watch-sde` runs the full ingest again if they never are.
 */
import type { JobContext, JobDefinition, JobLogger } from "../core";
import type { ReferenceColumn, ReferenceId } from "./missingReferences";
import { createById } from "./ensureReferences";
import {
  findMissingIds,
  referenceColumns,
  referencedIds,
} from "./missingReferences";

type AnyRow = Record<string, unknown>;

/** What one outermost write has done so far. */
interface FanOut {
  /** Tables written since it started: a row still missing is not coming. */
  filled: Set<string>;
  /** Jobs running because a row was missing. */
  running: Set<string>;
  secondWrites: (() => Promise<void>)[];
  /** Records that every second write is done; set once one is needed. */
  recordComplete?: () => Promise<void>;
}

// Ingests run one write at a time in a process, so the current one is enough.
let current: FanOut | null = null;

/** Runs `work` in the current fan-out, or in a new one it then completes. */
async function inFanOut<Result>(
  work: (fanOut: FanOut) => Promise<Result>,
): Promise<Result> {
  if (current) return work(current);
  const fanOut: FanOut = {
    filled: new Set(),
    running: new Set(),
    secondWrites: [],
  };
  current = fanOut;
  try {
    const result = await work(fanOut);
    // A second write can fill more tables, which queue their own.
    for (;;) {
      const secondWrite = fanOut.secondWrites.shift();
      if (!secondWrite) break;
      await secondWrite();
    }
    await fanOut.recordComplete?.();
    return result;
  } finally {
    current = null;
  }
}

const log = (
  message: string | Record<string, unknown>,
  meta?: Record<string, unknown>,
) => console.log(message, ...(meta ? [meta] : []));
const logger: JobLogger = { debug: log, info: log, warn: log, error: log };

/** The jobs that fill tables read files and write rows; they start no others. */
const startsNoJobs = () =>
  Promise.reject(new Error("A job run to fill a table cannot start others"));
const context: JobContext<never> = {
  payload: {} as never,
  logger,
  attempt: 1,
  run: (_name, fn) => fn(),
  send: startsNoJobs,
  invoke: startsNoJobs,
  sleep: startsNoJobs,
};

async function runJob(fanOut: FanOut, job: JobDefinition) {
  if (fanOut.running.has(job.id)) {
    throw new Error(`${job.id} needs rows that only ${job.id} itself creates`);
  }
  fanOut.running.add(job.id);
  await job.handler(context);
  fanOut.running.delete(job.id);
}

/** The job that brings in `table` in full, if one does. */
export async function jobFilling(table: string) {
  // Imported here because the registry imports every job, and they import this.
  const { registry } = await import("../index");
  return registry.jobs.find((job) => job.fills === table);
}

/** Creates what it can of `ids` in `target`; returns those that stay missing. */
async function fill(
  fanOut: FanOut,
  target: string,
  ids: Iterable<ReferenceId>,
): Promise<Set<ReferenceId>> {
  let missing = await findMissingIds(target, ids);
  if (missing.size === 0) return missing;

  const job = await jobFilling(target);
  if (!job) return createById(target, missing);
  if (!fanOut.filled.has(target)) {
    console.log(
      `Running ${job.id}: ${missing.size} ${target} rows are missing`,
    );
    await runJob(fanOut, job);
    fanOut.filled.add(target);
    missing = await findMissingIds(target, missing);
  }
  return missing;
}

async function fillAll(
  fanOut: FanOut,
  rows: AnyRow[],
  columns: ReferenceColumn[],
) {
  const missing = new Map<string, Set<ReferenceId>>();
  for (const [target, ids] of referencedIds(rows, columns)) {
    missing.set(target, await fill(fanOut, target, ids));
  }
  return missing;
}

const warnMissing = (
  table: string | undefined,
  { column, target }: ReferenceColumn,
  missing: Map<string, Set<ReferenceId>>,
  outcome: string,
) => {
  const ids = missing.get(target);
  if (!ids?.size) return;
  console.warn(
    `${table}.${column}: ${ids.size} ${target} ids exist nowhere; ${outcome}`,
    [...ids].slice(0, 20),
  );
};

/**
 * Creates the rows of `target` that are missing among `ids`, for a job that
 * reads them before it writes. Returns the ids that exist nowhere.
 */
export const fillReferences = (target: string, ids: Iterable<ReferenceId>) =>
  inFanOut((fanOut) => fill(fanOut, target, ids));

/**
 * Writes `rows` to `table` with every row they point at in place. `write` runs
 * once with all of them and, if any nullable reference had to be filled first,
 * again with `isSecondWrite` and only the rows concerned.
 *
 * A row whose required reference exists nowhere is left out, and a nullable
 * reference that exists nowhere stays null; both are logged.
 */
export const writeWithReferences = <Row extends AnyRow, Result>(
  table: string | undefined,
  rows: Row[],
  write: (rows: Row[], isSecondWrite: boolean) => Promise<Result>,
): Promise<Result> =>
  inFanOut(async (fanOut) => {
    const columns = referenceColumns(table);
    const required = columns.filter((c) => c.required);
    const optional = columns.filter((c) => !c.required);

    const holds = (
      row: Row,
      { column, target }: ReferenceColumn,
      missing: Map<string, Set<ReferenceId>>,
    ) => missing.get(target)?.has(row[column] as ReferenceId) ?? false;
    const withoutMissing = (
      row: Row,
      missing: Map<string, Set<ReferenceId>>,
    ) => {
      const dangling = optional.filter((c) => holds(row, c, missing));
      return dangling.length === 0
        ? row
        : {
            ...row,
            ...Object.fromEntries(dangling.map((c) => [c.column, null])),
          };
    };

    const unavailable = await fillAll(fanOut, rows, required);
    const writable = rows.filter(
      (row) => !required.some((c) => holds(row, c, unavailable)),
    );
    if (writable.length < rows.length) {
      for (const c of required) {
        warnMissing(table, c, unavailable, "left out the rows that need them");
      }
    }

    const absent = new Map<string, Set<ReferenceId>>();
    for (const [target, ids] of referencedIds(writable, optional)) {
      absent.set(target, await findMissingIds(target, ids));
    }
    const incomplete = writable.filter((row) =>
      optional.some((c) => holds(row, c, absent)),
    );
    if (incomplete.length > 0 && !fanOut.recordComplete) {
      // Imported here so that only a run that needs Redis loads it.
      const { recordSdeIncomplete } =
        await import("../jobs/scrape/sde/sdeIngestState");
      fanOut.recordComplete = await recordSdeIncomplete();
    }
    const result = await write(
      writable.map((row) => withoutMissing(row, absent)),
      false,
    );
    if (table) fanOut.filled.add(table);

    if (incomplete.length > 0) {
      fanOut.secondWrites.push(async () => {
        const missing = await fillAll(fanOut, incomplete, optional);
        for (const c of optional) {
          warnMissing(table, c, missing, "stored as null");
        }
        await write(
          incomplete.map((row) => withoutMissing(row, missing)),
          true,
        );
      });
    }
    return result;
  });
