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

// ---------------------------------------------------------------------------
// new-build
// ---------------------------------------------------------------------------

/** How many entities a build's diff added, modified and removed. */
export interface BuildChangeSummary {
  added: number;
  modified: number;
  removed: number;
}

export interface AnnouncedBuild {
  build: number;
  /** When the server got it (YYYY-MM-DD), when known. */
  date: string | null;
  /** The diff from the build before it; null when there is none. */
  summary: BuildChangeSummary | null;
}

export interface NewBuildMessageOptions {
  siteUrl: string;
  /** The server the builds reached, e.g. "tranquility". */
  server: string;
  /** The newest build. */
  build: AnnouncedBuild;
  /**
   * Builds between the last one announced and {@link build}, newest first,
   * when more than one arrived since the last post.
   */
  earlier?: AnnouncedBuild[];
  /** When the build history recorded it (ISO 8601), when known. */
  recordedAt?: string | null;
}

const MAX_LISTED_EARLIER_BUILDS = 10;

const capitalize = (text: string): string =>
  text.charAt(0).toUpperCase() + text.slice(1);

const plural = (n: number, noun: string): string =>
  `${n.toLocaleString("en-US")} ${noun}${n === 1 ? "" : "s"}`;

/**
 * One line on what a build changed: "18 changes to the static data: 15 added,
 * 3 modified". `undefined` when the history holds no diff into it.
 */
export const describeBuildChanges = (
  summary: BuildChangeSummary | null,
): string | undefined => {
  if (!summary) return undefined;
  const total = summary.added + summary.modified + summary.removed;
  if (total === 0) return "No changes to the static data.";
  const parts = (["added", "modified", "removed"] as const)
    .filter((op) => summary[op] > 0)
    .map((op) => `${summary[op].toLocaleString("en-US")} ${op}`);
  return `${plural(total, "change")} to the static data: ${parts.join(", ")}.`;
};

export function newBuildMessage({
  siteUrl,
  server,
  build,
  earlier = [],
  recordedAt,
}: NewBuildMessageOptions): DiscordMessage {
  const pageUrl = (b: number) => `${siteUrl}/history/build/${b}`;
  const lines: string[] = [];
  const changes = describeBuildChanges(build.summary);
  if (changes) lines.push(changes);
  if (earlier.length > 0) {
    const listed = earlier.slice(0, MAX_LISTED_EARLIER_BUILDS);
    if (lines.length > 0) lines.push("");
    lines.push(
      `Also new since the last announcement (${plural(earlier.length, "build")}):`,
    );
    for (const b of listed) {
      const detail = [b.date, describeBuildChanges(b.summary)]
        .filter(Boolean)
        .join(" · ");
      lines.push(
        `[${b.build}](${pageUrl(b.build)})${detail ? ` — ${detail}` : ""}`,
      );
    }
    if (earlier.length > listed.length) {
      lines.push(`…and ${earlier.length - listed.length} more`);
    }
  }
  if (lines.length > 0) lines.push("");
  lines.push(`[See what changed](${pageUrl(build.build)})`);

  const fields: EmbedField[] = [
    { name: "Server", value: capitalize(server), inline: true },
  ];
  if (build.date) {
    fields.push({ name: "Released", value: build.date, inline: true });
  }

  return {
    embeds: [
      {
        title: `New EVE build: ${build.build}`,
        url: pageUrl(build.build),
        description: truncate(lines.join("\n"), 4000),
        color: Color.blue,
        fields,
        ...(recordedAt ? { timestamp: recordedAt } : {}),
      },
    ],
  };
}
