"use client";

import { EveEntityName } from "@jitaspace/eve-components";

/** The names of characters, as a comma-separated run of text. */
export function CharacterNames({
  ids,
  detail,
}: Readonly<{
  ids: number[];
  /** What to say after each name. */
  detail?: (id: number, index: number) => string;
}>) {
  return ids.map((id, index) => (
    <span key={id}>
      {index > 0 && ", "}
      <EveEntityName span inherit entityId={id} category="character" />
      {detail?.(id, index)}
    </span>
  ));
}
