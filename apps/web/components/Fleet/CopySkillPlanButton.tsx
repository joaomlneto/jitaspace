"use client";

import { useMemo } from "react";
import { Button, CopyButton } from "@mantine/core";

import { useEsiNameLookup } from "@jitaspace/hooks";

import type { MissingSkill } from "~/lib/fleet/fits";
import { skillPlanText } from "~/lib/fleet/skillPlan";
import { useSkillPlan } from "./useFleetFits";

/** Copies what a character has left to train for a fit, to paste into EVE. */
export function CopySkillPlanButton({
  characterId,
  missing,
}: Readonly<{ characterId: number; missing: MissingSkill[] }>) {
  const plan = useSkillPlan(characterId, missing);
  const entries = useMemo(
    () =>
      (plan ?? []).map(({ skillId }) => ({
        id: skillId,
        category: "inventory_type" as const,
      })),
    [plan],
  );
  const names = useEsiNameLookup(entries);
  // An Alpha clone can lack only the clone state: nothing to train then.
  if (plan?.length === 0) return null;
  const nameOf = (id: number) => names[id.toString()]?.value?.name;
  const isReady = plan?.every(({ skillId }) => nameOf(skillId)) ?? false;

  return (
    <CopyButton
      value={
        isReady && plan ? skillPlanText(plan, (id) => nameOf(id) ?? "") : ""
      }
      timeout={3000}
    >
      {({ copied, copy }) => (
        <Button
          size="compact-xs"
          variant="default"
          disabled={!isReady}
          onClick={copy}
        >
          {copied ? "Copied: paste it in EVE" : "Copy skill plan"}
        </Button>
      )}
    </CopyButton>
  );
}
