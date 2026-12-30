import type { MissingSkill } from "./fits";

/** Levels of one skill still to train: `from` up to and including `to`. */
export interface SkillPlanStep {
  skillId: number;
  from: number;
  to: number;
}

/** Deeper than any chain of prerequisites in the game; stops bad data looping. */
const MAX_DEPTH = 12;

/**
 * What to train to close a fit's gap, prerequisites first. `fetchRequired`
 * answers which skills a set of types needs, and a skill is a type like any
 * other. A skill the pilot already has met its own prerequisites when it was
 * injected, so only unknown skills are looked into.
 */
export async function buildSkillPlan(
  missing: readonly Pick<MissingSkill, "skillId" | "requiredLevel">[],
  skills: readonly { skill_id: number; trained_skill_level: number }[],
  fetchRequired: (typeIds: number[]) => Promise<Record<string, number>>,
): Promise<SkillPlanStep[]> {
  const trained = new Map(
    skills.map((skill) => [skill.skill_id, skill.trained_skill_level]),
  );
  // Insertion order is training order reversed: a skill met again further down
  // the tree moves to the end, behind everything that needs it.
  const levels = new Map<number, number>();
  let layer = new Map(
    missing.map(({ skillId, requiredLevel }) => [skillId, requiredLevel]),
  );
  for (let depth = 0; layer.size > 0 && depth < MAX_DEPTH; depth++) {
    for (const [skillId, level] of layer) {
      const highest = Math.max(level, levels.get(skillId) ?? 0);
      levels.delete(skillId);
      levels.set(skillId, highest);
    }
    const unknown = [...layer.keys()].filter((id) => !trained.has(id));
    if (unknown.length === 0) break;
    const required = await fetchRequired(unknown);
    layer = new Map(
      Object.entries(required).map(([id, level]) => [Number(id), level]),
    );
  }
  return [...levels].reverse().flatMap(([skillId, to]) => {
    // Levels an Alpha clone has trained but cannot use need no training.
    const from = (trained.get(skillId) ?? 0) + 1;
    return from <= to ? [{ skillId, from, to }] : [];
  });
}

/** The plan as EVE's skill plans read it from the clipboard: a level a line. */
export function skillPlanText(
  steps: readonly SkillPlanStep[],
  nameOf: (skillId: number) => string,
): string {
  return steps
    .flatMap(({ skillId, from, to }) =>
      Array.from(
        { length: to - from + 1 },
        (_, index) => `${nameOf(skillId)} ${from + index}`,
      ),
    )
    .join("\n");
}
