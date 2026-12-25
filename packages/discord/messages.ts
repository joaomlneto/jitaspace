import type { DiscordMessage, EmbedField } from "./types";

const Color = {
  green: 0x2f9e44,
  red: 0xe03131,
  yellow: 0xf59f00,
  grey: 0x868e96,
  blue: 0x1c7ed6,
} as const;

/** Cuts text to `max` characters, ending in an ellipsis when it was cut. */
export const truncate = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;

/** Escapes the characters Discord would read as markdown. */
export const escapeMarkdown = (text: string): string =>
  text.replace(/([\\*_~`|>[\]()#-])/g, "\\$1");

// ---------------------------------------------------------------------------
// deploy
// ---------------------------------------------------------------------------

export interface DeployCommit {
  sha: string;
  /** First line of the commit message. */
  title: string;
}

export interface DeployMessageOptions {
  siteUrl: string;
  /** https://github.com/<owner>/<repo> */
  repoUrl: string;
  /** The commit now being served. */
  commit: string;
  /** The commit served before it, when known. */
  previousCommit?: string;
  /**
   * The newest commits between the two, oldest first, when they could be
   * listed. Need not be all of them: see `totalCommits`.
   */
  commits?: DeployCommit[];
  /** How many commits there are between the two; defaults to `commits`'s. */
  totalCommits?: number;
}

const MAX_LISTED_COMMITS = 15;

export function deployMessage({
  siteUrl,
  repoUrl,
  commit,
  previousCommit,
  commits,
  totalCommits = commits?.length ?? 0,
}: DeployMessageOptions): DiscordMessage {
  const short = commit.slice(0, 7);
  const lines: string[] = [];
  if (commits && commits.length > 0) {
    // Newest first, as people read a changelog.
    const listed = [...commits].reverse().slice(0, MAX_LISTED_COMMITS);
    for (const { sha, title } of listed) {
      // Squash merges end in "(#123)": link the pull request rather than
      // escaping the number into plain text.
      const pr = /\s*\(#(\d+)\)$/.exec(title);
      const text = escapeMarkdown(
        truncate(pr ? title.slice(0, pr.index) : title, 120),
      );
      const prLink = pr ? ` ([#${pr[1]}](${repoUrl}/pull/${pr[1]}))` : "";
      lines.push(
        `[\`${sha.slice(0, 7)}\`](${repoUrl}/commit/${sha}) ${text}${prLink}`,
      );
    }
    if (totalCommits > listed.length) {
      lines.push(`…and ${totalCommits - listed.length} more`);
    }
  }
  const compare =
    previousCommit && previousCommit !== commit
      ? `[Compare changes](${repoUrl}/compare/${previousCommit}...${commit})`
      : undefined;
  if (compare) lines.push("", compare);

  return {
    embeds: [
      {
        title: "Website updated",
        url: siteUrl,
        description:
          lines.length > 0
            ? truncate(lines.join("\n"), 4000)
            : `Now serving [\`${short}\`](${repoUrl}/commit/${commit}).`,
        color: Color.green,
        footer: { text: `Version ${short}` },
        timestamp: new Date().toISOString(),
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// job-failed
// ---------------------------------------------------------------------------

export interface JobFailedMessageOptions {
  taskId: string;
  runId?: string;
  attempt?: number;
  error: unknown;
}

const describeError = (error: unknown): string => {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
};

export function jobFailedMessage({
  taskId,
  runId,
  attempt,
  error,
}: JobFailedMessageOptions): DiscordMessage {
  const fields: EmbedField[] = [];
  if (runId) fields.push({ name: "Run", value: `\`${runId}\``, inline: true });
  if (attempt !== undefined) {
    fields.push({ name: "Attempt", value: String(attempt), inline: true });
  }
  // A code block shows the error verbatim; only a closing fence could break it.
  const detail = truncate(describeError(error), 1500).replaceAll("```", "'''");
  return {
    embeds: [
      {
        title: `Job failed: ${truncate(taskId, 200)}`,
        description: `\`\`\`\n${detail}\n\`\`\``,
        color: Color.red,
        fields,
        timestamp: new Date().toISOString(),
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// killmail-scrape
// ---------------------------------------------------------------------------

export type KillmailScrapeStatus =
  | "success"
  | "idle"
  | "rate_limited"
  | "failed";

export interface KillmailScrapeMessageOptions {
  status: KillmailScrapeStatus;
  summary: string;
  processed?: number;
  range?: string;
  lag?: string;
  latestSequence?: bigint | string | null;
  nextSequence?: bigint | string | null;
  attackers?: number;
  victimItems?: number;
  throttledUntil?: string | null;
}

const SCRAPE_STATUS: Record<
  KillmailScrapeStatus,
  { label: string; color: number }
> = {
  success: { label: "Success", color: Color.green },
  idle: { label: "Idle", color: Color.grey },
  rate_limited: { label: "Rate limited", color: Color.yellow },
  failed: { label: "Failed", color: Color.red },
};

export function killmailScrapeMessage(
  options: KillmailScrapeMessageOptions,
): DiscordMessage {
  const fields: EmbedField[] = [];
  const add = (
    name: string,
    value: string | number | bigint | null | undefined,
  ) => {
    if (value === null || value === undefined) return;
    fields.push({ name, value: value.toString(), inline: true });
  };
  add("Processed", options.processed);
  add("Range", options.range);
  add("Lag", options.lag);
  add("Latest cursor", options.latestSequence);
  add("Next cursor", options.nextSequence);
  add("Attackers", options.attackers);
  add("Victim items", options.victimItems);
  add("Throttled until", options.throttledUntil);

  const { label, color } = SCRAPE_STATUS[options.status];
  return {
    embeds: [
      {
        title: `scrapeRecentKills: ${label}`,
        description: truncate(options.summary, 2000),
        color,
        fields,
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// sde-schema-drift
// ---------------------------------------------------------------------------

export interface SdeSchemaDriftMessageOptions {
  /** The build whose schema was checked. */
  buildNumber: number;
  /** The build the committed snapshot was taken from. */
  snapshotBuildNumber: number;
  addedTables: string[];
  removedTables: string[];
  changedTables: {
    table: string;
    /** `path: signature` */
    added: string[];
    /** `path: signature` */
    removed: string[];
    changed: { path: string; from: string; to: string }[];
  }[];
  /** CCP's own changelog entries since the snapshot, as readable notes. */
  changelog: { date: string; afterBuildNumber: number; notes: string[] }[];
  /** The command that refreshes the snapshot once the change is handled. */
  refreshCommand: string;
}

/** Most lines listed per table before the rest are counted instead. */
const MAX_LINES_PER_TABLE = 8;

export function sdeSchemaDriftMessage({
  buildNumber,
  snapshotBuildNumber,
  addedTables,
  removedTables,
  changedTables,
  changelog,
  refreshCommand,
}: SdeSchemaDriftMessageOptions): DiscordMessage {
  const lines: string[] = [];
  const code = (text: string) => `\`${text.replaceAll("`", "'")}\``;
  if (addedTables.length > 0) {
    lines.push(`**New tables:** ${addedTables.map(code).join(", ")}`);
  }
  if (removedTables.length > 0) {
    lines.push(`**Removed tables:** ${removedTables.map(code).join(", ")}`);
  }
  for (const { table, added, removed, changed } of changedTables) {
    const entries = [
      ...added.map((field) => `+ ${code(field)}`),
      ...removed.map((field) => `− ${code(field)}`),
      ...changed.map(
        ({ path, from, to }) => `~ ${code(path)}: ${code(from)} → ${code(to)}`,
      ),
    ];
    lines.push("", `**${escapeMarkdown(table)}**`);
    lines.push(...entries.slice(0, MAX_LINES_PER_TABLE));
    if (entries.length > MAX_LINES_PER_TABLE) {
      lines.push(`…and ${entries.length - MAX_LINES_PER_TABLE} more`);
    }
  }
  if (changelog.length > 0) {
    lines.push("", "**CCP's schema changelog**");
    for (const { date, afterBuildNumber, notes } of changelog) {
      lines.push(`*${date}, after build ${afterBuildNumber}*`);
      lines.push(
        ...notes
          .slice(0, MAX_LINES_PER_TABLE)
          .map((note) => `• ${escapeMarkdown(truncate(note, 200))}`),
      );
      if (notes.length > MAX_LINES_PER_TABLE) {
        lines.push(`…and ${notes.length - MAX_LINES_PER_TABLE} more`);
      }
    }
  }
  return {
    embeds: [
      {
        title: `SDE schema changed in build ${buildNumber}`,
        description: truncate(lines.join("\n").trim(), 4000),
        color: Color.yellow,
        footer: {
          text: truncate(
            `Compared with the snapshot from build ${snapshotBuildNumber}. Once handled, refresh it: ${refreshCommand}`,
            2048,
          ),
        },
        timestamp: new Date().toISOString(),
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// /type
// ---------------------------------------------------------------------------

export interface TypeMessageOptions {
  siteUrl: string;
  type: {
    typeId: number;
    name: string;
    description: string;
    group: { name: string; category: { name: string } };
  };
}

const ENTITIES: Record<string, string> = {
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  amp: "&",
};

/** Drops EVE's HTML-like markup, decodes entities and collapses whitespace. */
const plainText = (markup: string): string => {
  let text = markup.replace(/<br\s*\/?>/gi, "\n");
  // Until nothing changes: removing one tag can join the pieces of another.
  for (let previous = ""; previous !== text; ) {
    previous = text;
    text = text.replace(/<[^>]*>/g, "");
  }
  return text
    .replace(/&(lt|gt|quot|apos|nbsp|amp|#\d+);/g, (entity, name: string) =>
      name.startsWith("#")
        ? String.fromCodePoint(Number(name.slice(1)))
        : (ENTITIES[name] ?? entity),
    )
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
};

export function typeMessage({
  siteUrl,
  type,
}: TypeMessageOptions): DiscordMessage {
  const description = plainText(type.description);
  return {
    embeds: [
      {
        title: type.name,
        url: `${siteUrl}/type/${type.typeId}`,
        description: description
          ? escapeMarkdown(truncate(description, 350))
          : undefined,
        color: Color.blue,
        thumbnail: {
          url: `https://images.evetech.net/types/${type.typeId}/icon?size=64`,
        },
        fields: [
          { name: "Group", value: type.group.name, inline: true },
          { name: "Category", value: type.group.category.name, inline: true },
        ],
      },
    ],
  };
}
