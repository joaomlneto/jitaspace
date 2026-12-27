import { securityStatusColor } from "@jitaspace/ui/Badge/securityStatus";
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
  /**
   * One sentence on what it changed: text with `<a href="…">` links, those to
   * JitaSpace pages as site paths. Shown for the newest build only.
   */
  summaryText?: string | null;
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

/** A path to one of the site's entity pages, e.g. `/dogma/attribute/30`. */
const ENTITY_PATH = /^(?:\/[a-z-]+)+\/\d+$/;

/**
 * A build's summary sentence as Discord markdown. Discord needs absolute URLs,
 * so a link to anything but a JitaSpace page keeps only its text.
 */
export const summaryMarkdown = (summary: string, siteUrl: string): string =>
  summary
    .replace(/\s+/g, " ")
    .trim()
    // Alternating plain text, href, link text.
    .split(/<a href="([^"<]*)">([^<]*)<\/a>/)
    .map((part, i, parts) => {
      if (i % 3 === 1) return "";
      const href = i % 3 === 2 ? (parts[i - 1] ?? "") : "";
      return ENTITY_PATH.test(href)
        ? link(part, `${siteUrl}${href}`)
        : escapeMarkdown(part);
    })
    .join("");

export function newBuildMessage({
  siteUrl,
  server,
  build,
  earlier = [],
  recordedAt,
}: NewBuildMessageOptions): DiscordMessage {
  const pageUrl = (b: number) => `${siteUrl}/history/build/${b}`;
  const lines: string[] = [];
  if (build.summaryText?.trim()) {
    lines.push(summaryMarkdown(build.summaryText, siteUrl));
  }
  const changes = describeBuildChanges(build.summary);
  if (changes) {
    if (lines.length > 0) lines.push("");
    lines.push(changes);
  }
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

  return {
    embeds: [
      {
        title: `New ${capitalize(server)} build: ${build.build}`,
        url: pageUrl(build.build),
        ...(lines.length > 0
          ? { description: truncate(lines.join("\n"), 4000) }
          : {}),
        color: Color.blue,
        ...(recordedAt ? { timestamp: recordedAt } : {}),
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// /search
// ---------------------------------------------------------------------------

/** A link to an entity's page, for an embed field. */
const pageLink = (siteUrl: string, route: string, id: number, name: string) =>
  `[${escapeMarkdown(name)}](${siteUrl}/${route}/${id})`;

/** The embed colour EVE uses for a security status, e.g. 0x4072d9 for 1.0. */
const securityColor = (securityStatus: number) =>
  Number.parseInt(securityStatusColor(securityStatus).slice(1), 16);

export interface SolarSystemMessageOptions {
  siteUrl: string;
  system: {
    solarSystemId: number;
    name: string;
    securityStatus: number;
    constellation: {
      constellationId: number;
      name: string;
      region: { regionId: number; name: string } | null;
    };
  };
}

export function solarSystemMessage({
  siteUrl,
  system,
}: SolarSystemMessageOptions): DiscordMessage {
  const { constellation } = system;
  const fields: EmbedField[] = [
    {
      name: "Security",
      value: formatSecurityStatus(system.securityStatus),
      inline: true,
    },
    {
      name: "Constellation",
      value: pageLink(
        siteUrl,
        "constellation",
        constellation.constellationId,
        constellation.name,
      ),
      inline: true,
    },
  ];
  if (constellation.region) {
    fields.push({
      name: "Region",
      value: pageLink(
        siteUrl,
        "region",
        constellation.region.regionId,
        constellation.region.name,
      ),
      inline: true,
    });
  }
  return {
    embeds: [
      {
        title: system.name,
        url: `${siteUrl}/system/${system.solarSystemId}`,
        color: securityColor(system.securityStatus),
        fields,
      },
    ],
  };
}

export interface ConstellationMessageOptions {
  siteUrl: string;
  constellation: {
    constellationId: number;
    name: string;
    region: { regionId: number; name: string } | null;
    solarSystemCount: number;
  };
}

export function constellationMessage({
  siteUrl,
  constellation,
}: ConstellationMessageOptions): DiscordMessage {
  const fields: EmbedField[] = [];
  if (constellation.region) {
    fields.push({
      name: "Region",
      value: pageLink(
        siteUrl,
        "region",
        constellation.region.regionId,
        constellation.region.name,
      ),
      inline: true,
    });
  }
  fields.push({
    name: "Solar systems",
    value: String(constellation.solarSystemCount),
    inline: true,
  });
  return {
    embeds: [
      {
        title: constellation.name,
        url: `${siteUrl}/constellation/${constellation.constellationId}`,
        color: Color.blue,
        fields,
      },
    ],
  };
}

export interface RegionMessageOptions {
  siteUrl: string;
  region: {
    regionId: number;
    name: string;
    description: string | null;
    constellationCount: number;
  };
}

export function regionMessage({
  siteUrl,
  region,
}: RegionMessageOptions): DiscordMessage {
  const description = plainText(region.description ?? "");
  return {
    embeds: [
      {
        title: region.name,
        url: `${siteUrl}/region/${region.regionId}`,
        description: description
          ? escapeMarkdown(truncate(description, 350))
          : undefined,
        color: Color.blue,
        fields: [
          {
            name: "Constellations",
            value: String(region.constellationCount),
            inline: true,
          },
        ],
      },
    ],
  };
}

export interface AllianceMessageOptions {
  siteUrl: string;
  alliance: {
    allianceId: number;
    name: string;
    ticker: string;
    dateFounded: Date;
    executorCorporation: { corporationId: number; name: string } | null;
    memberCorporationCount: number;
  };
}

export function allianceMessage({
  siteUrl,
  alliance,
}: AllianceMessageOptions): DiscordMessage {
  const fields: EmbedField[] = [
    { name: "Ticker", value: escapeMarkdown(alliance.ticker), inline: true },
    {
      name: "Founded",
      value: alliance.dateFounded.toISOString().slice(0, 10),
      inline: true,
    },
    {
      name: "Corporations",
      value: String(alliance.memberCorporationCount),
      inline: true,
    },
  ];
  if (alliance.executorCorporation) {
    fields.push({
      name: "Executor",
      value: pageLink(
        siteUrl,
        "corporation",
        alliance.executorCorporation.corporationId,
        alliance.executorCorporation.name,
      ),
      inline: true,
    });
  }
  return {
    embeds: [
      {
        title: alliance.name,
        url: `${siteUrl}/alliance/${alliance.allianceId}`,
        color: Color.blue,
        thumbnail: {
          url: `https://images.evetech.net/alliances/${alliance.allianceId}/logo?size=64`,
        },
        fields,
      },
    ],
  };
}

export interface FactionMessageOptions {
  siteUrl: string;
  faction: {
    factionId: number;
    name: string;
    description: string;
    /** The faction's own corporation, whose logo is the faction's. */
    corporationId: number | null;
    /** Its home system. */
    solarSystem: { solarSystemId: number; name: string } | null;
  };
}

export function factionMessage({
  siteUrl,
  faction,
}: FactionMessageOptions): DiscordMessage {
  const description = plainText(faction.description);
  return {
    embeds: [
      {
        title: faction.name,
        url: `${siteUrl}/faction/${faction.factionId}`,
        description: description
          ? escapeMarkdown(truncate(description, 350))
          : undefined,
        color: Color.blue,
        thumbnail: faction.corporationId
          ? {
              url: `https://images.evetech.net/corporations/${faction.corporationId}/logo?size=64`,
            }
          : undefined,
        fields: faction.solarSystem
          ? [
              {
                name: "Home system",
                value: pageLink(
                  siteUrl,
                  "system",
                  faction.solarSystem.solarSystemId,
                  faction.solarSystem.name,
                ),
                inline: true,
              },
            ]
          : [],
      },
    ],
  };
}

export interface StationMessageOptions {
  siteUrl: string;
  station: {
    stationId: number;
    name: string;
    typeId: number;
    solarSystem: { solarSystemId: number; name: string } | null;
    owner: { corporationId: number; name: string } | null;
  };
}

export function stationMessage({
  siteUrl,
  station,
}: StationMessageOptions): DiscordMessage {
  const fields: EmbedField[] = [];
  if (station.solarSystem) {
    fields.push({
      name: "Solar system",
      value: pageLink(
        siteUrl,
        "system",
        station.solarSystem.solarSystemId,
        station.solarSystem.name,
      ),
      inline: true,
    });
  }
  if (station.owner) {
    fields.push({
      name: "Owner",
      value: pageLink(
        siteUrl,
        "corporation",
        station.owner.corporationId,
        station.owner.name,
      ),
      inline: true,
    });
  }
  return {
    embeds: [
      {
        title: station.name,
        url: `${siteUrl}/station/${station.stationId}`,
        color: Color.blue,
        thumbnail: {
          url: `https://images.evetech.net/types/${station.typeId}/render?size=64`,
        },
        fields,
      },
    ],
  };
}
