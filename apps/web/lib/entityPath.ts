import type { EntityKind } from "@jitaspace/ui";

const ENTITY_ROUTE: Record<EntityKind, string> = {
  alliance: "alliance",
  category: "category",
  character: "character",
  corporation: "corporation",
  faction: "faction",
  group: "group",
  killmail: "kill",
  solar_system: "system",
  type: "type",
  war: "war",
};

/**
 * The page for an entity: the one place the entity cards and the entity anchors
 * (`AllianceAnchor`, `EveEntityAnchor`, …) take their routes from.
 */
export const entityPath = (kind: EntityKind, id: number | string): string =>
  `/${ENTITY_ROUTE[kind]}/${id}`;
