import type { BuildPage } from "~/lib/history";
import { collectionMeta, entityTypeMeta } from "~/lib/history";
import { groupEntityChanges } from "~/lib/history-sections";
import { LANGUAGE_LABEL } from "~/lib/resource-history";

/**
 * The model behind the patch-notes card. Picked on 2026-10-11 against Sonnet 5.5
 * and Haiku 5.5 over 18 real builds: the best at naming what a build is about,
 * and the only one that kept to the length limit. At ~$0.015 a build, cost
 * does not enter into it.
 */
export const PATCH_NOTES_MODEL = "claude-opus-5-5";

/**
 * Revision of {@link PATCH_NOTES_SYSTEM_PROMPT} and {@link patchNotesInput},
 * stored with each summary. Raise it whenever either changes: a summary from an
 * older revision counts as missing, so the next runs rewrite the recent ones.
 *
 * 2: one sentence of at most 140 characters (1 asked for two, up to 260, which
 * the card's two lines cut off).
 */
export const PATCH_NOTES_PROMPT_VERSION = 2;

/**
 * The card shows two lines of text: about 190 characters on a wide desktop in
 * the narrowest theme font, fewer in the others, about 100 on a phone. Longer
 * text is asked for again.
 */
export const PATCH_NOTES_MAX_LENGTH = 140;

/** Names listed per section; the rest are counted, not listed. */
const NAMES_PER_SECTION = 25;

export const PATCH_NOTES_SYSTEM_PROMPT = `You write the blurb on the "Patch Notes" card on the home page of JitaSpace, an EVE Online companion website. The card sits under the title "Patch Notes: Build N" and links to the full list of changes, so your blurb should tell a player at a glance what this build is about.

You are given what changed in EVE's static game data for one client build: for each kind of record, a count and up to ${NAMES_PER_SECTION} names (the rest are counted, not listed). After a changed record's name, the parentheses say which part of it changed: "dogma" is its attributes or effects, "skill index", "skin license", "type" its basic properties, and so on. The changed values themselves are not given. "(no name)" means the record has no name to show.

Rules:
- Group the changes into themes a player would recognise, and lead with the most player-relevant one.
- Only state what the list supports. Name only things (factions, ships, places, sites) that appear in it.
- Values are not given, so never say something was buffed, nerfed, increased, reduced, reworked, minor or major, and do not guess a new item's role, ship class or stats from internal names. "Changes to the attributes of …" is fine; calling a build small or large from its counts is fine.
- Some names are internal: anything with "(DO NOT TRANSLATE)", "Non Interactable …", spawners, camelCase or run-together identifiers (shipBonusDroneTrackingGF2, FWLargeNavy), file paths, and "(no name)" rows. Describe them generically ("new NPC spawns in Pochven wormholes", "Faction Warfare ship lists"); never quote them.
- Do not mention localization strings, icons, graphics or resource files unless they are all there is.
- The card shows two short lines, so lead with the main theme and leave out the rest if it does not fit.
- Plain text, no markdown, no build number, no date. One sentence, at most ${PATCH_NOTES_MAX_LENGTH} characters.`;

const fmt = (n: number) => n.toLocaleString("en-US");

/**
 * The user message for one build: its change list as the build's history page
 * groups it ({@link groupEntityChanges}), with names, in plain text.
 */
export function patchNotesInput(page: BuildPage): string {
  const lines: string[] = [
    `${page.date ?? "Date unknown"} · ${fmt(page.changes.length)} changes`,
  ];

  const { added, changed, removed } = page.files;
  if (added.length + changed.length + removed.length > 0)
    lines.push(
      `Resource files: +${fmt(added.length)} new · ${fmt(changed.length)} changed · −${fmt(removed.length)} removed`,
    );
  // English first, then by code, as the build page lists them.
  const englishFirst = (lang: string) => (lang === "en-us" ? 0 : 1);
  const languages = Object.entries(page.strings).sort(
    ([a], [b]) => englishFirst(a) - englishFirst(b) || a.localeCompare(b),
  );
  if (languages.length > 0) {
    lines.push("Localization strings:");
    for (const [lang, rows] of languages) {
      const count = (kind: string) =>
        rows.filter((r) => r.kind === kind).length;
      lines.push(
        `- ${LANGUAGE_LABEL[lang] ?? lang}: +${fmt(count("added"))} · ${fmt(count("changed"))} changed · −${fmt(count("removed"))}`,
      );
    }
  }

  for (const group of groupEntityChanges(page.changes)) {
    const plural = entityTypeMeta(group.entityType).plural.toLowerCase();
    const names = page.names[group.entityType] ?? {};
    const label = (id: number) => `${names[id] ?? "(no name)"} #${id}`;
    const section = <T>(
      title: string,
      rows: readonly T[],
      line: (row: T) => string,
    ) => {
      if (rows.length === 0) return;
      lines.push("", `## ${title} ${plural} (${fmt(rows.length)})`);
      for (const row of rows.slice(0, NAMES_PER_SECTION)) lines.push(line(row));
      if (rows.length > NAMES_PER_SECTION)
        lines.push(`… and ${fmt(rows.length - NAMES_PER_SECTION)} more`);
    };
    section("New", group.added, label);
    section("Removed", group.removed, label);
    section("Changed", group.changed, ({ id, badges }) => {
      const parts = badges.map(({ collection, kind }) => {
        const part = collectionMeta(collection).label.toLowerCase();
        return kind === "modified" ? part : `${part} ${kind}`;
      });
      return `${label(id)} (${parts.join(", ")})`;
    });
  }

  return lines.join("\n");
}
