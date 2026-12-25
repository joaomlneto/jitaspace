"use client";

import { Text } from "@mantine/core";

import { EveEntityName } from "@jitaspace/eve-components";

import type { FleetFit } from "./useFleetFits";
import { CopySkillPlanButton } from "./CopySkillPlanButton";
import { MissingSkills } from "./MissingSkills";
import { useFitChecks } from "./useFleetFits";

/** Whether one of the user's own characters can fly each fit, and why not. */
export function OwnVerdict({
  characterId,
  fit,
  fits,
}: Readonly<{ characterId: number; fit: FleetFit; fits: FleetFit[] }>) {
  const missing = useFitChecks(characterId, fits)[fit.key];
  if (!missing) return null;
  return (
    <Text size="sm" component="div">
      <EveEntityName
        span
        inherit
        fw={500}
        entityId={characterId}
        category="character"
      />{" "}
      {missing.length === 0 ? (
        "can fly this."
      ) : (
        <>
          cannot fly this yet. Missing: <MissingSkills missing={missing} />{" "}
          <CopySkillPlanButton characterId={characterId} missing={missing} />
        </>
      )}
    </Text>
  );
}
