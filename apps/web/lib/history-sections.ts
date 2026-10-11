import type { EntityChangeRow } from "~/lib/history";
import { primaryCollectionOf } from "~/lib/history";

// Section order on a build page; anything unlisted sorts last, alphabetically.
const ENTITY_ORDER = [
  "type",
  "category",
  "group",
  "marketGroup",
  "metaGroup",
  "typeList",
  "dogmaAttribute",
  "dogmaAttributeCategory",
  "dogmaUnit",
  "dogmaEffect",
  "dbuffCollection",
  "graphic",
  "graphicMaterialSet",
  "icon",
  "faction",
  "race",
  "bloodline",
  "ancestry",
  "corporationActivity",
  "npcCorporation",
  "npcCorporationDivision",
  "npcCharacter",
  "agentInSpace",
  "mission",
  "epicArc",
  "dungeon",
  "archetype",
  "schematic",
  "stationOperation",
  "stationService",
  "region",
  "constellation",
  "solarSystem",
  "planet",
  "moon",
  "asteroidBelt",
  "npcStation",
  "star",
  "secondarySun",
  "stargate",
  "landmark",
  "cloneGrade",
  "skin",
  "skinMaterial",
];
const entityRank = (et: string) => {
  const i = ENTITY_ORDER.indexOf(et);
  return i === -1 ? ENTITY_ORDER.length : i;
};

/** One collection that touched a changed entity, and how. */
export interface ChangeBadge {
  collection: string;
  kind: EntityChangeRow["kind"];
}

/** One entity kind's New / Removed / Changed lists within a build. */
export interface EntityKindChanges {
  entityType: string;
  /** Born in this build: added to the kind's primary collection. */
  added: number[];
  /** Retired in this build: removed from the kind's primary collection. */
  removed: number[];
  /** Everything else, by id, with a badge per collection that touched it. */
  changed: { id: number; badges: ChangeBadge[] }[];
}

/**
 * Groups a build's decoded-SDE changes into the sections its history page
 * shows, ordered type → … → skin. Shared by that page and by the patch-notes
 * summary, so the model is shown the same lists a reader is.
 */
export function groupEntityChanges(
  changes: readonly EntityChangeRow[],
): EntityKindChanges[] {
  const byEntityType = new Map<string, EntityChangeRow[]>();
  for (const c of changes) {
    const et = c.entityType ?? "type";
    const list = byEntityType.get(et) ?? [];
    list.push(c);
    byEntityType.set(et, list);
  }
  return [...byEntityType.entries()]
    .sort(([a], [b]) => entityRank(a) - entityRank(b) || a.localeCompare(b))
    .map(([entityType, rows]) => groupKind(entityType, rows));
}

function groupKind(
  entityType: string,
  changes: readonly EntityChangeRow[],
): EntityKindChanges {
  const primary = primaryCollectionOf(entityType);
  const isPrimary = (c?: string) => (c ?? "types") === primary;

  const added = changes
    .filter((c) => isPrimary(c.collection) && c.kind === "added")
    .map((c) => c.entityId);
  const removed = changes
    .filter((c) => isPrimary(c.collection) && c.kind === "removed")
    .map((c) => c.entityId);

  // Everything that isn't a primary birth/death is a per-entity change, with a
  // badge for each collection that touched it.
  const changedById = new Map<number, ChangeBadge[]>();
  for (const c of changes) {
    if (isPrimary(c.collection) && c.kind !== "modified") continue;
    const list = changedById.get(c.entityId) ?? [];
    list.push({ collection: c.collection ?? "types", kind: c.kind });
    changedById.set(c.entityId, list);
  }
  const changed = [...changedById.entries()]
    .sort(([a], [b]) => a - b)
    .map(([id, badges]) => ({ id, badges }));

  return { entityType, added, removed, changed };
}
