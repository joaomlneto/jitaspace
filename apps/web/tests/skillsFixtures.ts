import type { CharactersSkillqueueSkill } from "@jitaspace/esi-client";
import type { CharacterSkill } from "@jitaspace/hooks";

import type { SkillCatalogEntry } from "~/components/Skills/skills";

export const NOW = Date.parse("2026-12-24T12:00:00Z");
export const HOUR = 60 * 60 * 1000;

export const GUNNERY = 3300;
export const SMALL_HYBRID = 3301;
export const NAVIGATION = 3449;
export const HIDDEN = 9999;

export const catalogEntry = (
  over: Partial<SkillCatalogEntry> & { typeId: number; name: string },
): SkillCatalogEntry => ({
  published: true,
  groupId: 255,
  groupName: "Gunnery Skills",
  rank: 1,
  primaryAttribute: "perception",
  secondaryAttribute: "willpower",
  ...over,
});

export const CATALOG: SkillCatalogEntry[] = [
  catalogEntry({ typeId: GUNNERY, name: "Gunnery" }),
  catalogEntry({ typeId: SMALL_HYBRID, name: "Small Hybrid Turret", rank: 2 }),
  catalogEntry({
    typeId: NAVIGATION,
    name: "Navigation",
    groupId: 275,
    groupName: "Navigation Skills",
    primaryAttribute: "intelligence",
    secondaryAttribute: null,
  }),
  catalogEntry({ typeId: HIDDEN, name: "Hidden Skill", published: false }),
];

export const skill = (
  skillId: number,
  level: number,
  skillPoints: number,
  activeLevel = level,
): CharacterSkill => ({
  skill_id: skillId,
  trained_skill_level: level,
  active_skill_level: activeLevel,
  skillpoints_in_skill: skillPoints,
});

/** A queue entry training from `startsIn` to `endsIn` hours from NOW. */
export const queued = (
  over: Partial<CharactersSkillqueueSkill> & {
    startsIn?: number;
    endsIn?: number;
  } = {},
): CharactersSkillqueueSkill => {
  const { startsIn, endsIn, ...entry } = over;
  const date = (hours?: number) =>
    hours === undefined
      ? undefined
      : new Date(NOW + hours * HOUR).toISOString();
  return {
    skill_id: SMALL_HYBRID,
    finished_level: 4,
    queue_position: 0,
    level_start_sp: 16000,
    training_start_sp: 16000,
    level_end_sp: 90510,
    start_date: date(startsIn),
    finish_date: date(endsIn),
    ...entry,
  };
};
