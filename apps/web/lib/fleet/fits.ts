import type { SharedFit } from "./share";

/** One of a character's saved fittings, as ESI gives it, in the shared form. */
export const toSharedFit = (fitting: {
  fitting_id: number;
  name: string;
  ship_type_id: number;
  items: { type_id: number; flag: string; quantity: number }[];
}): SharedFit => ({
  id: String(fitting.fitting_id),
  name: fitting.name.slice(0, 100),
  shipTypeId: fitting.ship_type_id,
  items: fitting.items.map((item) => ({
    typeId: item.type_id,
    flag: item.flag,
    quantity: item.quantity,
  })),
});

/**
 * Items a fit carries rather than uses. ESI's saved fittings also list loaded
 * charges as cargo, so ammunition is left out of the skill check: which of the
 * charges aboard a pilot means to load is not in the fit.
 */
const CARRIED_FLAGS = new Set(["Cargo", "Invalid"]);

/** The types a pilot needs the skills for to fly a fit: hull, modules, drones. */
export function flownTypeIds(fit: SharedFit): number[] {
  const typeIds = new Set([fit.shipTypeId]);
  for (const item of fit.items) {
    if (!CARRIED_FLAGS.has(item.flag)) typeIds.add(item.typeId);
  }
  return [...typeIds].sort((a, b) => a - b);
}

export interface MissingSkill {
  skillId: number;
  requiredLevel: number;
  /** The level the pilot can use now, which on an Alpha clone is capped. */
  activeLevel: number;
}

export function missingSkills(
  requiredSkills: Record<string, number>,
  skills: readonly { skill_id: number; active_skill_level: number }[],
): MissingSkill[] {
  const active = new Map(
    skills.map((skill) => [skill.skill_id, skill.active_skill_level]),
  );
  return Object.entries(requiredSkills).flatMap(([id, requiredLevel]) => {
    const skillId = Number(id);
    const activeLevel = active.get(skillId) ?? 0;
    return activeLevel < requiredLevel
      ? [{ skillId, requiredLevel, activeLevel }]
      : [];
  });
}
