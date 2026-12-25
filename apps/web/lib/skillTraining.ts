/** How EVE skills train: the character attributes, a skill's rank, its SP. */

/** The five character attributes, in the order the game lists them. */
export const CHARACTER_ATTRIBUTES = [
  "intelligence",
  "perception",
  "charisma",
  "willpower",
  "memory",
] as const;

export type CharacterAttribute = (typeof CHARACTER_ATTRIBUTES)[number];

export const CHARACTER_ATTRIBUTE_LABELS: Record<CharacterAttribute, string> = {
  intelligence: "Intelligence",
  perception: "Perception",
  charisma: "Charisma",
  willpower: "Willpower",
  memory: "Memory",
};

/** A skill's two training attributes and its rank, as dogma attributes. */
export const PRIMARY_ATTRIBUTE_ID = 180;
export const SECONDARY_ATTRIBUTE_ID = 181;
export const SKILL_TIME_CONSTANT_ID = 275;

/** The dogma attribute ids the training attributes above point at. */
export const CHARACTER_ATTRIBUTE_BY_DOGMA_ID = new Map<
  number,
  CharacterAttribute
>([
  [164, "charisma"],
  [165, "intelligence"],
  [166, "memory"],
  [167, "perception"],
  [168, "willpower"],
]);

/**
 * Skill points at a level, from the skill's rank; null without a rank. The
 * game's formula, rounded up per skill: scaling a rounded rank-1 table instead
 * overstates level II by a few points.
 */
export function skillPointsAt(
  level: number,
  rank: number | null,
): number | null {
  if (rank === null) return null;
  if (level <= 0) return 0;
  return Math.ceil(250 * rank * Math.sqrt(32 ** (level - 1)));
}
