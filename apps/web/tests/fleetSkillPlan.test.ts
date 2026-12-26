import { describe, expect, it, jest } from "@jest/globals";

import { buildSkillPlan, skillPlanText } from "~/lib/fleet/skillPlan";

// Made-up tree: 1 needs 2 at III and 3 at I; 2 needs 3 at IV; 3 needs nothing.
const TREE: Record<number, Record<string, number>> = {
  1: { 2: 3, 3: 1 },
  2: { 3: 4 },
};
const fetchRequired = jest.fn((ids: number[]) => {
  const levels: Record<string, number> = {};
  for (const id of ids) {
    for (const [skill, level] of Object.entries(TREE[id] ?? {})) {
      levels[skill] = Math.max(levels[skill] ?? 0, level);
    }
  }
  return Promise.resolve(levels);
});
const skill = (skill_id: number, trained_skill_level: number) => ({
  skill_id,
  trained_skill_level,
});

describe("buildSkillPlan", () => {
  it("puts prerequisites first, at the highest level anything needs", async () => {
    expect(
      await buildSkillPlan(
        [{ skillId: 1, requiredLevel: 2 }],
        [],
        fetchRequired,
      ),
    ).toEqual([
      { skillId: 3, from: 1, to: 4 },
      { skillId: 2, from: 1, to: 3 },
      { skillId: 1, from: 1, to: 2 },
    ]);
  });

  it("starts from what is trained, and asks nothing about known skills", async () => {
    fetchRequired.mockClear();
    expect(
      await buildSkillPlan(
        [{ skillId: 1, requiredLevel: 5 }],
        [skill(1, 3)],
        fetchRequired,
      ),
    ).toEqual([{ skillId: 1, from: 4, to: 5 }]);
    expect(fetchRequired).not.toHaveBeenCalled();
  });

  it("is empty when only the clone state is in the way", async () => {
    expect(
      await buildSkillPlan(
        [{ skillId: 1, requiredLevel: 5 }],
        [skill(1, 5)],
        fetchRequired,
      ),
    ).toEqual([]);
  });

  it("ends even if the data goes round in circles", async () => {
    const plan = await buildSkillPlan(
      [{ skillId: 1, requiredLevel: 1 }],
      [],
      () => Promise.resolve({ 1: 1 }),
    );
    expect(plan).toEqual([{ skillId: 1, from: 1, to: 1 }]);
  });
});

it("writes one level a line", () => {
  expect(
    skillPlanText(
      [
        { skillId: 3, from: 3, to: 4 },
        { skillId: 1, from: 1, to: 1 },
      ],
      (id) => `Skill ${id}`,
    ),
  ).toBe("Skill 3 3\nSkill 3 4\nSkill 1 1");
});
