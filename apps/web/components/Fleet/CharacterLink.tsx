"use client";

import { EveEntityName } from "@jitaspace/eve-components";

import { EveEntityAnchor } from "~/components/Anchor";

/** A character's name, linked to their page. */
export function CharacterLink({
  characterId,
}: Readonly<{ characterId: number }>) {
  return (
    <EveEntityAnchor inherit entityId={characterId} category="character">
      <EveEntityName span inherit entityId={characterId} category="character" />
    </EveEntityAnchor>
  );
}
