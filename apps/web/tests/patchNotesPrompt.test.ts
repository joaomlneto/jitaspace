import { describe, expect, it } from "@jest/globals";

import type { BuildPage, EntityChangeRow } from "~/lib/history";
import { patchNotesInput } from "~/lib/patch-notes-prompt";

const page = (overrides: Partial<BuildPage> = {}): BuildPage => ({
  build: 3579973,
  date: "2026-10-06",
  changes: [],
  names: {},
  files: { added: [], changed: [], removed: [] },
  strings: {},
  ...overrides,
});

const row = (
  entityId: number,
  kind: EntityChangeRow["kind"],
  collection?: string,
  entityType?: string,
): EntityChangeRow => ({
  entityId,
  kind,
  ...(collection ? { collection } : {}),
  ...(entityType ? { entityType } : {}),
});

describe("patchNotesInput", () => {
  it("lists each kind's new, removed and changed records, by name", () => {
    const input = patchNotesInput(
      page({
        changes: [
          row(95741, "added", "types"),
          row(3300, "modified", "requiredSkillsIndex"),
          row(3300, "modified", "typeDogma"),
          row(96040, "added", "skinLicenses"),
          row(12974, "added", "skins", "skin"),
          row(14585, "modified", "dungeons", "dungeon"),
          row(2201, "removed", "dbuffCollections", "dbuffCollection"),
        ],
        names: {
          type: { 95741: "Akoman", 3300: "Gunnery", 96040: "Apostle SKIN" },
          skin: { 12974: "Damavik Blood Raiders" },
          dbuffCollection: { 2201: "Remote Repair Impedance" },
        },
      }),
    );

    expect(input).toBe(
      [
        "2026-10-06 · 7 changes",
        "",
        "## New types (1)",
        "Akoman #95741",
        "",
        "## Changed types (2)",
        "Gunnery #3300 (skill index, dogma)",
        "Apostle SKIN #96040 (skin license added)",
        "",
        "## Removed dbuffs (1)",
        "Remote Repair Impedance #2201",
        "",
        "## Changed dungeons (1)",
        "(no name) #14585 (dungeon)",
        "",
        "## New skins (1)",
        "Damavik Blood Raiders #12974",
      ].join("\n"),
    );
  });

  it("lists 25 names per section and counts the rest", () => {
    const changes = Array.from({ length: 30 }, (_, i) =>
      row(1000 + i, "added", "types"),
    );
    const lines = patchNotesInput(page({ changes })).split("\n");

    expect(lines).toContain("## New types (30)");
    expect(lines.filter((l) => /^\(no name\) #\d+$/.test(l))).toHaveLength(25);
    expect(lines.at(-1)).toBe("… and 5 more");
  });

  it("summarizes resource files and localization strings as counts", () => {
    const input = patchNotesInput(
      page({
        date: null,
        files: { added: ["a", "b"], changed: ["c"], removed: [] },
        strings: {
          de: [{ id: 3, kind: "removed", from: "x" }],
          "en-us": [
            { id: 1, kind: "added", to: "New text" },
            { id: 2, kind: "changed", from: "a", to: "b" },
          ],
        },
      }),
    );

    expect(input).toBe(
      [
        "Date unknown · 0 changes",
        "Resource files: +2 new · 1 changed · −0 removed",
        "Localization strings:",
        "- English: +1 · 1 changed · −0",
        "- German: +0 · 0 changed · −1",
      ].join("\n"),
    );
  });

  it("groups counts in a fixed locale", () => {
    const changes = Array.from({ length: 1200 }, (_, i) =>
      row(i + 1, "modified", "dungeons", "dungeon"),
    );
    const input = patchNotesInput(page({ changes }));

    expect(input).toMatch(/^2026-10-06 · 1,200 changes/);
    expect(input).toContain("## Changed dungeons (1,200)");
    expect(input).toContain("… and 1,175 more");
  });
});
