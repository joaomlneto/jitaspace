/**
 * Turns the pending changesets into versions and changelog entries.
 *
 * Every commit on `main` goes live when it lands, so each commit that added
 * changesets is a release of its own, dated the day it landed on `main` (UTC,
 * which is also EVE time). Run on an up-to-date `main`, this replays the
 * pending changesets in the order they landed, however long they have waited:
 *
 * - `@jitaspace/web` is versioned by date: `YYYY-MM-DD-NN`, where NN counts
 *   that day's releases of the web app, from 01.
 * - Every other package gets a semver bump per release: the largest bump its
 *   changesets in that release ask for. Packages are not bumped for a change
 *   in a dependency alone: they all depend on each other through `workspace:*`.
 *
 * Changelog entries link the pull request that brought them, or the commit
 * when it was pushed straight to `main`. The changesets it consumes are
 * deleted, and the changelogs are left for Prettier (`pnpm version-packages`
 * runs it).
 *
 * Usage: node --import tsx/esm .changeset/version-packages.ts
 */

import { execFileSync } from "node:child_process";
import {
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import process from "node:process";

const WEB = "@jitaspace/web";
const CHANGESET_DIR = ".changeset";

type Bump = "major" | "minor" | "patch";
const BUMPS: readonly Bump[] = ["patch", "minor", "major"];

interface Changeset {
  file: string;
  bumps: Map<string, Bump>;
  summary: string;
}

interface Release {
  /** The commit that added the changesets; absent if not committed yet. */
  sha?: string;
  /** YYYY-MM-DD, UTC. */
  date: string;
  pullRequest?: number;
  changesets: Changeset[];
}

interface Workspace {
  dir: string;
  version: string;
}

const git = (...args: string[]): string =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 << 20 });

const isBump = (value: string): value is Bump =>
  (BUMPS as readonly string[]).includes(value);

function parseChangeset(file: string): Changeset {
  const text = readFileSync(join(CHANGESET_DIR, file), "utf8");
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!match) throw new Error(`${file}: no frontmatter`);
  const [, frontmatter = "", summary = ""] = match;
  const bumps = new Map<string, Bump>();
  for (const line of frontmatter.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const entry = /^\s*["']?([^"':]+?)["']?\s*:\s*(\w+)\s*$/.exec(line);
    if (!entry) throw new Error(`${file}: cannot read "${line}"`);
    const [, name = "", bump = ""] = entry;
    if (bump === "none") continue;
    if (!isBump(bump)) throw new Error(`${file}: unknown bump "${bump}"`);
    bumps.set(name, bump);
  }
  return { file, bumps, summary: summary.trim() };
}

/** Every workspace package by name (pnpm-workspace.yaml: apps, packages, tooling). */
function readWorkspaces(): Map<string, Workspace> {
  const workspaces = new Map<string, Workspace>();
  for (const root of ["apps", "packages", "tooling"]) {
    if (!existsSync(root)) continue;
    for (const entry of readdirSync(root)) {
      const manifest = join(root, entry, "package.json");
      if (!existsSync(manifest)) continue;
      const { name, version } = JSON.parse(readFileSync(manifest, "utf8")) as {
        name: string;
        version?: string;
      };
      workspaces.set(name, { dir: dirname(manifest), version: version ?? "" });
    }
  }
  return workspaces;
}

/**
 * The commit on `main` that added each changeset, oldest first. Merge commits
 * are compared with their first parent, so a pull request merged with a merge
 * commit counts as one release, like a squashed one.
 */
function readReleases(changesets: Changeset[]): Release[] {
  const log = git(
    "log",
    "--first-parent",
    "--diff-merges=first-parent",
    "--diff-filter=A",
    "--format=@@%H%x09%cI%x09%s",
    "--name-only",
    "HEAD",
    "--",
    CHANGESET_DIR,
  );
  const addedBy = new Map<string, Omit<Release, "changesets">>();
  const order: string[] = [];
  let current: Omit<Release, "changesets"> | undefined;
  for (const line of log.split("\n")) {
    if (line.startsWith("@@")) {
      const [sha = "", committed = "", subject = ""] = line
        .slice(2)
        .split("\t");
      const pullRequest =
        /\(#(\d+)\)\s*$/.exec(subject)?.[1] ??
        /^Merge pull request #(\d+)/.exec(subject)?.[1];
      current = {
        sha,
        date: new Date(committed).toISOString().slice(0, 10),
        pullRequest: pullRequest ? Number(pullRequest) : undefined,
      };
      order.push(sha);
    } else if (line.startsWith(`${CHANGESET_DIR}/`) && current) {
      // The log is newest first, so the oldest commit that added a file wins.
      addedBy.set(line.slice(CHANGESET_DIR.length + 1), current);
    }
  }

  const releases = new Map<string, Release>();
  for (const changeset of changesets) {
    const commit = addedBy.get(changeset.file) ?? {
      // Not committed yet: a release dated today.
      date: new Date().toISOString().slice(0, 10),
    };
    const key = commit.sha ?? "uncommitted";
    const release = releases.get(key) ?? { ...commit, changesets: [] };
    release.changesets.push(changeset);
    releases.set(key, release);
  }
  const position = (release: Release) =>
    release.sha ? order.indexOf(release.sha) : -1;
  // `order` is newest first; uncommitted changesets come last.
  return [...releases.values()].sort((a, b) => position(b) - position(a));
}

function bumpVersion(version: string, bump: Bump): string {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version);
  if (!match) throw new Error(`cannot bump version "${version}"`);
  const [major, minor, patch] = match.slice(1).map(Number) as [
    number,
    number,
    number,
  ];
  if (bump === "major") return `${major + 1}.0.0`;
  if (bump === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

/** The last NN used for each day in the web changelog's headings. */
function webReleasesPerDay(changelog: string): Map<string, number> {
  const perDay = new Map<string, number>();
  for (const [, day = "", n = ""] of changelog.matchAll(
    /^## (\d{4}-\d{2}-\d{2})-(\d+)\s*$/gm,
  )) {
    perDay.set(day, Math.max(perDay.get(day) ?? 0, Number(n)));
  }
  return perDay;
}

function repositoryUrl(): string | undefined {
  try {
    const remote = git("remote", "get-url", "origin").trim();
    const match = /github\.com[:/](.+?)(?:\.git)?$/.exec(remote);
    return match ? `https://github.com/${match[1]}` : undefined;
  } catch {
    return undefined;
  }
}

/** One list item: the summary, with its source linked after its first paragraph. */
function entry(summary: string, release: Release, repo?: string): string {
  let link = "";
  if (repo && release.pullRequest) {
    link = ` ([#${release.pullRequest}](${repo}/pull/${release.pullRequest}))`;
  } else if (repo && release.sha) {
    link = ` ([${release.sha.slice(0, 7)}](${repo}/commit/${release.sha}))`;
  }
  const paragraphs = summary.split(/\n\s*\n/);
  // "Added a page: ([#1](…))" reads badly; "Added a page ([#1](…)):" doesn't.
  paragraphs[0] = (paragraphs[0] ?? "").replace(/(:?)$/, `${link}$1`);
  const lines = paragraphs.join("\n\n").split("\n");
  return lines
    .map((line, i) => (i === 0 ? `- ${line}` : line.trim() ? `  ${line}` : ""))
    .join("\n");
}

function section(heading: string, entries: string[]): string {
  // A list with a multi-paragraph item is "loose": Markdown and Prettier want
  // a blank line between all of its items.
  const loose = entries.some((item) => item.includes("\n\n"));
  return `## ${heading}\n\n${entries.join(loose ? "\n\n" : "\n")}\n`;
}

/** Puts new sections (newest first) above the changelog's existing ones. */
function prependSections(path: string, name: string, sections: string[]): void {
  const existing = existsSync(path)
    ? readFileSync(path, "utf8")
    : `# ${name}\n`;
  const firstRelease = existing.search(/^## /m);
  const head = (
    firstRelease === -1 ? existing : existing.slice(0, firstRelease)
  ).trimEnd();
  const rest = firstRelease === -1 ? "" : existing.slice(firstRelease);
  writeFileSync(
    path,
    `${head}\n\n${sections.join("\n")}${rest ? `\n${rest}` : ""}`,
  );
}

function setVersion(dir: string, version: string): void {
  const path = join(dir, "package.json");
  const text = readFileSync(path, "utf8");
  const field = /("version"\s*:\s*)"[^"]*"/;
  if (!field.test(text)) throw new Error(`${path}: no "version" field to set`);
  writeFileSync(
    path,
    text.replace(field, (_, key: string) => `${key}"${version}"`),
  );
}

function main(): void {
  const files = readdirSync(CHANGESET_DIR)
    .filter((file) => file.endsWith(".md") && file !== "README.md")
    .sort();
  if (files.length === 0) {
    console.log("No pending changesets.");
    return;
  }
  const changesets = files.map(parseChangeset);
  const workspaces = readWorkspaces();
  for (const changeset of changesets) {
    for (const name of changeset.bumps.keys()) {
      if (!workspaces.has(name)) {
        throw new Error(`${changeset.file}: no workspace named ${name}`);
      }
    }
  }

  const repo = repositoryUrl();
  const releases = readReleases(changesets);
  const webDir = workspaces.get(WEB)?.dir;
  const perDay = webDir
    ? webReleasesPerDay(
        existsSync(join(webDir, "CHANGELOG.md"))
          ? readFileSync(join(webDir, "CHANGELOG.md"), "utf8")
          : "",
      )
    : new Map<string, number>();

  // Per package: its version after each release, and the sections to add.
  const versions = new Map<string, string>();
  const sections = new Map<string, string[]>();

  for (const release of releases) {
    const byPackage = new Map<string, { bump: Bump; entries: string[] }>();
    for (const changeset of release.changesets) {
      for (const [name, bump] of changeset.bumps) {
        const pkg = byPackage.get(name) ?? { bump, entries: [] };
        if (BUMPS.indexOf(bump) > BUMPS.indexOf(pkg.bump)) pkg.bump = bump;
        pkg.entries.push(entry(changeset.summary, release, repo));
        byPackage.set(name, pkg);
      }
    }
    for (const [name, { bump, entries }] of byPackage) {
      let version: string;
      let heading: string;
      if (name === WEB) {
        const n = (perDay.get(release.date) ?? 0) + 1;
        perDay.set(release.date, n);
        version = `${release.date}-${String(n).padStart(2, "0")}`;
        heading = version;
      } else {
        const previous =
          versions.get(name) ?? workspaces.get(name)?.version ?? "0.0.0";
        version = bumpVersion(previous, bump);
        heading = `${version} — ${release.date}`;
      }
      versions.set(name, version);
      // Newest first in the changelog.
      sections.set(name, [
        section(heading, entries),
        ...(sections.get(name) ?? []),
      ]);
    }
  }

  for (const [name, version] of versions) {
    const workspace = workspaces.get(name);
    if (!workspace) continue;
    setVersion(workspace.dir, version);
    prependSections(
      join(workspace.dir, "CHANGELOG.md"),
      name,
      sections.get(name) ?? [],
    );
    console.log(`${name}: ${workspace.version} → ${version}`);
  }
  for (const file of files) rmSync(join(CHANGESET_DIR, file));
  console.log(
    `${files.length} changesets in ${releases.length} releases, ${versions.size} packages.`,
  );
}

if (process.argv[1]?.endsWith("version-packages.ts")) main();
