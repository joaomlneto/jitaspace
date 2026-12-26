"use client";

import { TypeName } from "@jitaspace/eve-components";

import type { MissingSkill } from "~/lib/fleet/fits";

/** The skills a character lacks, as a comma-separated run of text. */
export function MissingSkills({
  missing,
}: Readonly<{ missing: MissingSkill[] }>) {
  return (
    <>
      {missing.map(({ skillId, requiredLevel, activeLevel }, index) => (
        <span key={skillId}>
          {index > 0 && ", "}
          <TypeName span inherit typeId={skillId} /> {requiredLevel} (has{" "}
          {activeLevel})
        </span>
      ))}
    </>
  );
}
