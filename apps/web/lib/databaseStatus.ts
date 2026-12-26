/**
 * Types and pure aggregation logic for the database status server function
 * (`app/status/actions.ts`) and the status-page dashboard.
 *
 * The relations are the database's own foreign keys, so the diagram shows what
 * is deployed rather than what `schema.prisma` says on this commit.
 *
 * The counts are PostgreSQL's estimated live row counts (read from
 * `pg_stat_user_tables.n_live_tup`), not exact
 * `count(*)` results — see `getDatabaseStatus` for why. This module only
 * shapes/aggregates the rows; the actual query lives in the server function.
 *
 * Keep this module free of server-only imports — client components import
 * types and constants from it.
 */

/**
 * How long a database snapshot is cached server-side (and effectively how
 * stale the dashboard may be). The request asked for "stale for a few
 * minutes"; the estimates are approximate anyway, so a shorter window would
 * not buy meaningfully fresher numbers.
 */
export const DATABASE_STATUS_STALE_MINUTES = 5;

/** One column of a table, as the database defines it. */
export interface DatabaseColumn {
  name: string;
  /** PostgreSQL's name for the type, e.g. `integer`. */
  type: string;
  /** Part of the table's primary key. */
  primaryKey: boolean;
  nullable: boolean;
}

export interface DatabaseTableStat {
  /** Physical table name (equals the Prisma model name — no `@@map` is used). */
  name: string;
  /** Human-friendly label derived from the table name. */
  label: string;
  /** Estimated number of rows, from PostgreSQL table statistics. */
  rowCount: number;
  /** In the order the database keeps them. */
  columns: DatabaseColumn[];
}

/** One foreign key: `table` holds `columns`, which point at a row of `references`. */
export interface DatabaseRelation {
  table: string;
  references: string;
  columns: string[];
  /** A column of the key is nullable, so a row may point at nothing. */
  optional: boolean;
  /** At most one row of `table` can point at any given row of `references`. */
  unique: boolean;
}

export interface DatabaseStatusResponse {
  fetchedAt: string;
  /** Server-side cache window, in minutes. */
  staleMinutes: number;
  /**
   * The counts are always estimates from table statistics; kept explicit so
   * the UI can label them honestly and so the meaning is obvious to callers.
   */
  approximate: boolean;
  /** Set when the database could not be reached. */
  error?: string;
  /** All tables, sorted by descending row count. */
  tables: DatabaseTableStat[];
  /** Foreign keys between those tables. */
  relations: DatabaseRelation[];
  totals: {
    tables: number;
    rows: number;
  };
}

/** Acronyms that should stay upper-cased in humanized table labels. */
const ACRONYMS: Record<string, string> = {
  npc: "NPC",
  esi: "ESI",
  sde: "SDE",
  id: "ID",
  ids: "IDs",
  url: "URL",
};

/**
 * Turn a physical table name into a display label, e.g.
 * `KillmailVictimItems` → "Killmail Victim Items",
 * `NpcCorporationDivision` → "NPC Corporation Division",
 * `_prisma_migrations` → "Prisma Migrations".
 */
export const humanizeTableName = (name: string): string => {
  const words = name
    .replace(/_/g, " ")
    // split runs of capitals followed by a capital+lowercase: "IDList" → "ID List"
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    // split lowercase/digit → uppercase boundaries: "killmailVictim" → "killmail Victim"
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(" ")
    .filter(Boolean);

  return words
    .map((word) => {
      const acronym = ACRONYMS[word.toLowerCase()];
      if (acronym) return acronym;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
};

export const buildDatabaseStatusResponse = ({
  rows,
  relations = [],
  fetchedAt,
  staleMinutes = DATABASE_STATUS_STALE_MINUTES,
  error,
}: {
  rows: Omit<DatabaseTableStat, "label">[];
  relations?: DatabaseRelation[];
  fetchedAt: Date;
  staleMinutes?: number;
  error?: string;
}): DatabaseStatusResponse => {
  const tables: DatabaseTableStat[] = rows
    .map((row) => ({
      name: row.name,
      label: humanizeTableName(row.name),
      // Guard against NaN/negative estimates so totals stay sane.
      rowCount: Number.isFinite(row.rowCount) ? Math.max(0, row.rowCount) : 0,
      columns: row.columns,
    }))
    .sort((a, b) => b.rowCount - a.rowCount || a.name.localeCompare(b.name));

  // A foreign key to a table that is not listed would have nowhere to go.
  const tableNames = new Set(tables.map((table) => table.name));

  const rowsTotal = tables.reduce((sum, table) => sum + table.rowCount, 0);

  return {
    fetchedAt: fetchedAt.toISOString(),
    staleMinutes,
    approximate: true,
    ...(error ? { error } : {}),
    tables,
    relations: relations.filter(
      (relation) =>
        tableNames.has(relation.table) && tableNames.has(relation.references),
    ),
    totals: {
      tables: tables.length,
      rows: rowsTotal,
    },
  };
};
