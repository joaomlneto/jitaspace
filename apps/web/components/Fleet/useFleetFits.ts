"use client";

import { useMemo } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";

import { useCharacterSkills } from "@jitaspace/hooks";

import type { MissingSkill } from "~/lib/fleet/fits";
import type { SharedFit } from "~/lib/fleet/share";
import type { SkillPlanStep } from "~/lib/fleet/skillPlan";
import { flownTypeIds, missingSkills } from "~/lib/fleet/fits";
import { fitKey } from "~/lib/fleet/share";
import { buildSkillPlan } from "~/lib/fleet/skillPlan";
import { useFleetSession, useFleetSettings } from "./fleetStore";

export interface FleetFit {
  key: string;
  ownerId: number;
  fit: SharedFit;
}

/** Every fit posted in a fleet, the user's own first. */
export function useFleetFits(fleetId: number): FleetFit[] {
  const postedFits = useFleetSettings((state) => state.postedFits);
  const exchanges = useFleetSession((state) => state.exchanges);

  return useMemo(() => {
    const fits = new Map<string, FleetFit>();
    const add = (ownerId: number, fit: SharedFit) => {
      const key = fitKey(ownerId, fit.id);
      // The user's own characters also hear each other's fits.
      if (!fits.has(key)) fits.set(key, { key, ownerId, fit });
    };
    for (const posted of postedFits) {
      if (posted.fleetId === fleetId) add(posted.characterId, posted.fit);
    }
    for (const { entries } of Object.values(exchanges)) {
      for (const { characterId, share } of entries) {
        for (const fit of share.fits ?? []) add(characterId, fit);
      }
    }
    return [...fits.values()];
  }, [postedFits, exchanges, fleetId]);
}

async function fetchRequiredSkills(
  types: string,
): Promise<Record<string, number>> {
  const response = await fetch(`/api/dogma/required-skills?types=${types}`);
  if (!response.ok) {
    throw new Error(`Required skills answered ${response.status}`);
  }
  return (await response.json()) as Record<string, number>;
}

/**
 * The skills one of the user's characters is missing for each fit, by fit key.
 * Worked out here, in the browser. Fits that cannot be judged (the skills are
 * not readable, or still loading) are left out.
 */
export function useFitChecks(
  characterId: number,
  fits: readonly FleetFit[],
): Record<string, MissingSkill[]> {
  const skills = useCharacterSkills(characterId).data?.data.skills;
  // Joined into one string so that it, and not the array's identity, decides
  // when anything is recomputed: `fits` is new on every sync.
  const typeLists = fits.map(({ fit }) => flownTypeIds(fit).join(","));
  const results = useQueries({
    queries: typeLists.map((types) => ({
      queryKey: ["required-skills", types],
      queryFn: () => fetchRequiredSkills(types),
      staleTime: Number.POSITIVE_INFINITY,
    })),
  });

  const checks: Record<string, MissingSkill[]> = {};
  fits.forEach(({ key }, index) => {
    const required = results[index]?.data;
    if (required && skills) checks[key] = missingSkills(required, skills);
  });
  return checks;
}

/**
 * What one of the user's characters has left to train for the skills it is
 * missing, prerequisites included, or undefined until that is worked out.
 */
export function useSkillPlan(
  characterId: number,
  missing: readonly MissingSkill[],
): SkillPlanStep[] | undefined {
  const skills = useCharacterSkills(characterId).data?.data.skills;
  return useQuery({
    queryKey: [
      "skill-plan",
      characterId,
      // Training a prerequisite shortens the plan without changing `missing`.
      skills?.reduce((sum, skill) => sum + skill.trained_skill_level, 0),
      missing.map(
        ({ skillId, requiredLevel, activeLevel }) =>
          `${skillId}:${activeLevel}-${requiredLevel}`,
      ),
    ],
    queryFn: () =>
      buildSkillPlan(missing, skills ?? [], (typeIds) =>
        fetchRequiredSkills(typeIds.join(",")),
      ),
    enabled: skills !== undefined && missing.length > 0,
    staleTime: Number.POSITIVE_INFINITY,
  }).data;
}
