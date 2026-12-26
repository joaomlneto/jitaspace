import { formatSecurityStatus, securityStatusBand } from "@jitaspace/utils";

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
// incursion
// ---------------------------------------------------------------------------

export type IncursionState = "established" | "mobilizing" | "withdrawing";

/** What a post says happened to the incursion. */
export type IncursionChange =
  | { kind: "spawned" }
  | { kind: "ended" }
  | {
      kind: "updated";
      /** Set when the state changed; the new one is the incursion's `state`. */
      previousState?: IncursionState;
      bossAppeared?: boolean;
      bossDisappeared?: boolean;
      /** ESI listed it again after it had been marked ended. */
      resumed?: boolean;
    };

export interface IncursionMessageOptions {
  siteUrl: string;
  change: IncursionChange;
  /** As of the poll that saw the change; for an ended one, as last seen. */
  incursion: {
    constellationId: number;
    constellationName?: string;
    regionId?: number;
    regionName?: string;
    stagingSolarSystemId: number;
    stagingSolarSystemName?: string;
    stagingSecurityStatus?: number;
    factionId: number;
    factionName?: string;
    state: IncursionState;
    /** 0 to 1, as ESI reports it. */
    influence: number;
    hasBoss: boolean;
    infestedSolarSystemCount: number;
  };
  /** When the poll that saw the change ran. */
  observedAt: Date;
}

const INCURSION_STATE_LABEL: Record<IncursionState, string> = {
  established: "Established",
  mobilizing: "Mobilizing",
  withdrawing: "Withdrawing",
};

const link = (text: string, url: string) => `[${escapeMarkdown(text)}](${url})`;

/** The headline and colour, from the most notable part of the change. */
const incursionHeadline = (
  change: IncursionChange,
  state: IncursionState,
): { verb: string; color: number } => {
  switch (change.kind) {
    case "spawned":
      return { verb: "spawned", color: Color.yellow };
    case "ended":
      return { verb: "ended", color: Color.grey };
    case "updated":
      if (change.resumed) return { verb: "is back", color: Color.yellow };
      if (change.previousState && change.previousState !== state) {
        return {
          verb: INCURSION_STATE_LABEL[state].toLowerCase(),
          color: Color.blue,
        };
      }
      if (change.bossAppeared)
        return { verb: "boss spawned", color: Color.red };
      if (change.bossDisappeared)
        return { verb: "boss gone", color: Color.green };
      return { verb: "updated", color: Color.blue };
  }
};

const incursionChangeLines = (
  change: IncursionChange,
  state: IncursionState,
): string[] => {
  if (change.kind === "spawned") return [];
  if (change.kind === "ended") return ["No longer listed by ESI."];
  const lines: string[] = [];
  if (change.resumed) {
    lines.push(
      "ESI lists it again after briefly dropping it: it had not ended.",
    );
  }
  if (change.previousState && change.previousState !== state) {
    lines.push(
      `State: ${INCURSION_STATE_LABEL[change.previousState]} → ${INCURSION_STATE_LABEL[state]}`,
    );
  }
  if (change.bossAppeared) lines.push("The boss site has spawned.");
  if (change.bossDisappeared) lines.push("The boss is no longer present.");
  return lines;
};

export function incursionMessage({
  siteUrl,
  change,
  incursion,
  observedAt,
}: IncursionMessageOptions): DiscordMessage {
  const constellation =
    incursion.constellationName ?? `Constellation ${incursion.constellationId}`;
  const { verb, color } = incursionHeadline(change, incursion.state);

  const staging = link(
    incursion.stagingSolarSystemName ??
      `System ${incursion.stagingSolarSystemId}`,
    `${siteUrl}/system/${incursion.stagingSolarSystemId}`,
  );
  const security =
    incursion.stagingSecurityStatus === undefined
      ? ""
      : ` (${formatSecurityStatus(incursion.stagingSecurityStatus)}, ${securityStatusBand(incursion.stagingSecurityStatus)})`;

  const fields: EmbedField[] = [];
  if (incursion.regionId !== undefined) {
    fields.push({
      name: "Region",
      value: link(
        incursion.regionName ?? `Region ${incursion.regionId}`,
        `${siteUrl}/region/${incursion.regionId}`,
      ),
      inline: true,
    });
  }
  fields.push(
    { name: "Staging system", value: `${staging}${security}`, inline: true },
    {
      name: "Faction",
      value: escapeMarkdown(
        incursion.factionName ?? `Faction ${incursion.factionId}`,
      ),
      inline: true,
    },
    {
      name: "State",
      value: INCURSION_STATE_LABEL[incursion.state],
      inline: true,
    },
    {
      name: "Influence",
      value: `${Math.round(incursion.influence * 100)}%`,
      inline: true,
    },
    {
      name: "Infested systems",
      value: String(incursion.infestedSolarSystemCount),
      inline: true,
    },
  );

  const lines = [
    ...incursionChangeLines(change, incursion.state),
    link("All incursions", `${siteUrl}/incursions`),
  ];
  return {
    embeds: [
      {
        title: truncate(`Incursion ${verb}: ${constellation}`, 256),
        url: `${siteUrl}/constellation/${incursion.constellationId}`,
        description: lines.join("\n"),
        color,
        fields,
        timestamp: observedAt.toISOString(),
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
  /** The build the committed schemas were taken from. */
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
  /** CCP's own changelog entries since that build, as readable notes. */
  changelog: { date: string; afterBuildNumber: number; notes: string[] }[];
  /** The command that refreshes the schemas once the change is handled. */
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
    lines.push(
      "",
      `**${escapeMarkdown(table)}**`,
      ...entries.slice(0, MAX_LINES_PER_TABLE),
    );
    if (entries.length > MAX_LINES_PER_TABLE) {
      lines.push(`…and ${entries.length - MAX_LINES_PER_TABLE} more`);
    }
  }
  if (changelog.length > 0) {
    lines.push("", "**CCP's schema changelog**");
    for (const { date, afterBuildNumber, notes } of changelog) {
      lines.push(
        `*${date}, after build ${afterBuildNumber}*`,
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
            `Compared with the schemas of build ${snapshotBuildNumber}. Once handled, refresh them: ${refreshCommand}`,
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
