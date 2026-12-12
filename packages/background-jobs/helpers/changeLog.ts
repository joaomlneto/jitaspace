/**
 * Keeps the history of an ESI endpoint that returns a list of entries, as a
 * change log: one row per entry for each stretch of time its values stayed
 * the same, so the entry at time T is the row with
 * `validFrom <= T < validUntil` (or `validUntil` null). The current list is
 * the rows with `validUntil` null.
 *
 * A log only grows forward in time. Each run first replays what EVE Ref
 * archived since the log's last reading, oldest first, which on the first
 * runs is the whole history; once it has caught up it adds ESI's own reading.
 * Every reading applied is recorded in EsiSnapshot, so a gap in the record
 * can be told from a stretch where nothing changed.
 */
import type { Db } from "@jitaspace/db";
import { Prisma } from "@jitaspace/db";

import type { JobLogger } from "../core";
import { eachEveRefSnapshot } from "./everefSnapshots.ts";
import { observedAtFromLastModified } from "./planInsurancePriceUpdates.ts";

const HOUR_MS = 3_600_000;

/** Minutes a run may spend replaying EVE Ref; the next run carries on. */
const EVEREF_BUDGET_MINUTES = 30;

/** A log this fresh may take ESI's reading even if EVE Ref cannot be read. */
const FRESH_MS = 24 * HOUR_MS;

/** A list this long does not halve between two readings; see Run.apply. */
const GUARDED_LIST_SIZE = 500;

type Scalar = string | number | boolean | null;
type Entry = Record<string, unknown>;

const PG_TYPES = {
  int: "int",
  int8: "int8",
  float8: "float8",
  text: "text",
  bool: "bool",
  timestamp: "timestamptz",
} as const;

export interface ChangeLogColumn {
  /** The column. */
  name: string;
  type: keyof typeof PG_TYPES;
  /** The entry's field, or how to work the value out of the entry. */
  from: string | ((entry: Entry) => unknown);
}

/** What sets one endpoint's log apart. Names are trusted, never user input. */
export interface ChangeLogStore {
  /** The ESI route; names the log's readings in EsiSnapshot. */
  endpoint: string;
  /** EVE Ref's directory for the endpoint. */
  archive: string;
  table: string;
  /** What identifies an entry. Never null. */
  keys: ChangeLogColumn[];
  /** What is tracked about it; null where ESI leaves a field out. */
  values: ChangeLogColumn[];
  /** The entries of a response, if it is not simply a list of them. */
  entries?: (response: unknown) => unknown[] | null;
}

const INVALID = Symbol("invalid");

const integer = (raw: unknown) =>
  typeof raw === "number" && Number.isSafeInteger(raw) ? raw : INVALID;

/** A present value as its column's type, or INVALID. */
const COERCIONS: Record<
  ChangeLogColumn["type"],
  (raw: unknown) => Scalar | typeof INVALID
> = {
  int: integer,
  int8: integer,
  float8: (raw) =>
    typeof raw === "number" && Number.isFinite(raw) ? raw : INVALID,
  bool: (raw) => (typeof raw === "boolean" ? raw : INVALID),
  text: (raw) => (typeof raw === "string" ? raw : INVALID),
  timestamp: (raw) => {
    const time = typeof raw === "string" ? new Date(raw) : null;
    return time && !Number.isNaN(+time) ? time.toISOString() : INVALID;
  },
};

const coerce = ({ type, from }: ChangeLogColumn, entry: Entry) => {
  const raw = typeof from === "string" ? entry[from] : from(entry);
  return raw === null || raw === undefined ? null : COERCIONS[type](raw);
};

const listOf = (response: unknown) =>
  Array.isArray(response) ? (response as unknown[]) : null;

/**
 * A response as the list's state: each entry's values, as JSON, by its key,
 * as JSON. Null when it is not a full response: EVE Ref archived the
 * occasional ESI error instead, and a list with a malformed entry is not
 * trusted for the rest.
 */
export function parseChangeLogEntries(
  store: ChangeLogStore,
  response: unknown,
): Map<string, string> | null {
  const entries = (store.entries ?? listOf)(response);
  if (entries === null) return null;
  const state = new Map<string, string>();
  for (const entry of entries) {
    if (typeof entry !== "object" || entry === null) return null;
    const fields = entry as Entry;
    const key = store.keys.map((column) => coerce(column, fields));
    const values = store.values.map((column) => coerce(column, fields));
    if (key.includes(null) || [...key, ...values].includes(INVALID)) {
      return null;
    }
    state.set(JSON.stringify(key), JSON.stringify(values));
  }
  return state;
}

/** The rows to close and to open to take a log from `state` to `next`. */
export function diffChangeLog(
  state: Map<string, string>,
  next: Map<string, string>,
) {
  /** Keys of rows that end: entries that changed or are no longer listed. */
  const closed: Scalar[][] = [];
  /** Key and values of rows that start: entries that are new or changed. */
  const opened: Scalar[][] = [];
  for (const [key, values] of next) {
    const current = state.get(key);
    if (current === values) continue;
    const keyValues = JSON.parse(key) as Scalar[];
    if (current !== undefined) closed.push(keyValues);
    opened.push([...keyValues, ...(JSON.parse(values) as Scalar[])]);
  }
  for (const key of state.keys()) {
    if (!next.has(key)) closed.push(JSON.parse(key) as Scalar[]);
  }
  return { closed, opened };
}

const identifier = (name: string) => Prisma.raw(`"${name}"`);

/** `unnest($1::int[], …) AS u(c0, …)` over `rows`, one array per column. */
const unnestRows = (columns: ChangeLogColumn[], rows: Scalar[][]) =>
  Prisma.sql`unnest(${Prisma.join(
    columns.map(
      (column, i) =>
        Prisma.sql`${rows.map((row) => row[i] ?? null)}::${Prisma.raw(PG_TYPES[column.type])}[]`,
    ),
  )}) AS u(${Prisma.join(columns.map((_, i) => Prisma.raw(`c${i}`)))})`;

/** The columns are `timestamp`, in UTC; the parameters carry a zone. */
const utc = (value: Prisma.Sql) => Prisma.sql`${value} AT TIME ZONE 'UTC'`;

type Source = "esi" | "everef";

/** The database side of a log. */
export const changeLogDb = {
  async latestReading(
    prisma: Db,
    store: ChangeLogStore,
  ): Promise<{ observedAt: Date; source: Source } | null> {
    return await prisma.esiSnapshot.findFirst({
      where: { endpoint: store.endpoint },
      orderBy: { observedAt: "desc" },
      select: { observedAt: true, source: true },
    });
  },

  /** The current list, in the form parseChangeLogEntries returns. */
  async loadState(prisma: Db, store: ChangeLogStore) {
    const columns = [...store.keys, ...store.values];
    const rows = await prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
      SELECT ${Prisma.join(columns.map((column) => identifier(column.name)))}
      FROM ${identifier(store.table)} WHERE "validUntil" IS NULL`);
    const stored = (
      { name }: ChangeLogColumn,
      row: Record<string, unknown>,
    ) => {
      const value = row[name];
      if (typeof value === "bigint") return Number(value);
      return value instanceof Date ? value.toISOString() : (value as Scalar);
    };
    return new Map(
      rows.map((row) => [
        JSON.stringify(store.keys.map((column) => stored(column, row))),
        JSON.stringify(store.values.map((column) => stored(column, row))),
      ]),
    );
  },

  /** Applies one reading's changes and records the reading, atomically. */
  apply(
    prisma: Db,
    store: ChangeLogStore,
    reading: { observedAt: Date; source: Source; entryCount: number },
    { closed, opened }: ReturnType<typeof diffChangeLog>,
  ) {
    const table = identifier(store.table);
    const at = utc(Prisma.sql`${reading.observedAt}::timestamptz`);
    const columns = [...store.keys, ...store.values];
    return prisma.$transaction(
      async (tx) => {
        if (closed.length > 0) {
          await tx.$executeRaw(Prisma.sql`
            UPDATE ${table} AS t SET "validUntil" = ${at}
            FROM ${unnestRows(store.keys, closed)}
            WHERE t."validUntil" IS NULL AND ${Prisma.join(
              store.keys.map(
                ({ name }, i) =>
                  Prisma.sql`t.${identifier(name)} = u.${Prisma.raw(`c${i}`)}`,
              ),
              " AND ",
            )}`);
        }
        if (opened.length > 0) {
          await tx.$executeRaw(Prisma.sql`
            INSERT INTO ${table}
              (${Prisma.join(columns.map(({ name }) => identifier(name)))}, "validFrom")
            SELECT ${Prisma.join(
              columns.map(({ type }, i) => {
                const value = Prisma.raw(`u.c${i}`);
                return type === "timestamp" ? utc(value) : value;
              }),
            )}, ${at}
            FROM ${unnestRows(columns, opened)}`);
        }
        await tx.esiSnapshot.createMany({
          data: [{ endpoint: store.endpoint, ...reading }],
          skipDuplicates: true,
        });
      },
      { timeout: 120_000, maxWait: 60_000 },
    );
  },
};

export interface ChangeLogStats {
  /** Readings applied, from EVE Ref and ESI together. */
  readings: number;
  /** Rows started: entries that appeared or changed. */
  changes: number;
  /** EVE Ref files skipped: an archived error, or a list that looked cut short. */
  skipped: number;
  /** Whether EVE Ref's archive was replayed to its end. */
  caughtUp: boolean;
  /** ESI's reading, when the run got as far as taking it. */
  esi: { observedAt: string; recorded: boolean } | null;
  latest: string | null;
}

/** One run over a log; see the top of the file. */
class Run {
  readonly stats = { readings: 0, changes: 0, skipped: 0 };

  constructor(
    private readonly prisma: Db,
    private readonly store: ChangeLogStore,
    private readonly logger: JobLogger,
    private state: Map<string, string>,
    public latest: { observedAt: Date; source: Source } | null,
  ) {}

  /**
   * Applies a reading newer than the log's last. False if it is not one: not
   * a response, or a response that looks cut short: a long list that halved
   * since a reading less than a day old. Short lists are exempt, since a
   * handful of campaigns does end within the hour, and so is a list that
   * stays halved for a day, since then it is not a glitch.
   */
  async apply(response: unknown, observedAt: Date, source: Source) {
    const next = parseChangeLogEntries(this.store, response);
    if (next === null) return false;
    if (
      this.state.size >= GUARDED_LIST_SIZE &&
      next.size * 2 < this.state.size &&
      this.latest !== null &&
      +observedAt - +this.latest.observedAt < FRESH_MS
    ) {
      this.logger.warn(`Skipped a ${this.store.endpoint} reading cut short`, {
        observedAt: observedAt.toISOString(),
        source,
        listed: next.size,
        held: this.state.size,
      });
      return false;
    }
    const changes = diffChangeLog(this.state, next);
    await changeLogDb.apply(
      this.prisma,
      this.store,
      { observedAt, source, entryCount: next.size },
      changes,
    );
    this.state = next;
    this.latest = { observedAt, source };
    this.stats.readings++;
    this.stats.changes += changes.opened.length;
    return true;
  }

  /** Replays EVE Ref's readings after the log's last; true if it ran out of them. */
  async replayEveRef(deadline: number) {
    for await (const snapshot of eachEveRefSnapshot(
      this.store.archive,
      this.latest?.observedAt ?? null,
    )) {
      if (Date.now() > deadline) return false;
      const { latest } = this;
      // ESI caches for an hour, so a response EVE Ref fetched within an hour
      // of our own poll's Last-Modified is the reading that poll stored.
      if (
        latest?.source === "esi" &&
        +latest.observedAt > +snapshot.fetchedAt - HOUR_MS
      ) {
        continue;
      }
      const applied = await this.apply(
        await snapshot.read(),
        snapshot.fetchedAt,
        "everef",
      );
      if (!applied) this.stats.skipped++;
    }
    return true;
  }
}

/**
 * One run of a change-log job: replays EVE Ref from where the log ends, then,
 * if that reached the present, adds the reading `pollEsi` returns.
 */
export async function trackChangeLog(
  prisma: Db,
  store: ChangeLogStore,
  pollEsi: () => Promise<{ data: unknown; headers: Record<string, unknown> }>,
  logger: JobLogger,
): Promise<{ stats: ChangeLogStats }> {
  const run = new Run(
    prisma,
    store,
    logger,
    await changeLogDb.loadState(prisma, store),
    await changeLogDb.latestReading(prisma, store),
  );

  let caughtUp: boolean;
  try {
    caughtUp = await run.replayEveRef(
      Date.now() + EVEREF_BUDGET_MINUTES * 60_000,
    );
  } catch (error) {
    // With the history in place, a gap beats falling behind. Without it, ESI's
    // reading would end the log's past before it was ever replayed.
    const { latest } = run;
    if (latest === null || Date.now() - +latest.observedAt > FRESH_MS) {
      throw error;
    }
    logger.warn(`EVE Ref's ${store.archive} archive could not be read`, {
      error: error instanceof Error ? error.message : String(error),
    });
    caughtUp = true;
  }

  let esi: ChangeLogStats["esi"] = null;
  if (caughtUp) {
    const response = await pollEsi();
    // Taken after the response: a poll that itself refreshes ESI's cache gets
    // a Last-Modified later than any time taken before the request.
    const observedAt = observedAtFromLastModified(
      response.headers["last-modified"],
      new Date(),
    );
    const isNew = run.latest === null || observedAt > run.latest.observedAt;
    if (isNew && !(await run.apply(response.data, observedAt, "esi"))) {
      throw new Error(`ESI returned no usable ${store.endpoint}`);
    }
    esi = { observedAt: observedAt.toISOString(), recorded: isNew };
  }

  const stats = {
    ...run.stats,
    caughtUp,
    esi,
    latest: run.latest?.observedAt.toISOString() ?? null,
  };
  logger.info(`${store.endpoint} run done`, stats);
  return { stats };
}
