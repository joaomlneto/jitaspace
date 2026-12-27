"use client";

import type { BadgeProps } from "@mantine/core";
import { Badge } from "@mantine/core";

import { HoverPrefetchLink } from "~/components/Link";
import {
  CSM_21_GOLD,
  CSM_21_RED,
  csmCandidateAnchor,
  isCsm21Candidate,
  isCsm21Member,
} from "~/config/csm";

export type CsmBadgeProps = Omit<BadgeProps, "children"> & {
  characterId?: number;
};

/**
 * "CSM 21" for an elected member of the Council of Stellar Management,
 * "CSM 21 Candidate" for a character who stood and was not elected, and
 * nothing for anyone else. Links to the character's card on `/csm`.
 */
export function CsmBadge({
  characterId,
  ...badgeProps
}: Readonly<CsmBadgeProps>) {
  if (characterId === undefined || !isCsm21Candidate(characterId)) return null;
  const elected = isCsm21Member(characterId);
  return (
    <Badge
      component={HoverPrefetchLink}
      href={`/csm#${csmCandidateAnchor(characterId)}`}
      color={elected ? CSM_21_GOLD : CSM_21_RED}
      c={elected ? "black" : undefined}
      variant="filled"
      style={{ cursor: "pointer" }}
      {...badgeProps}
    >
      {elected ? "CSM 21" : "CSM 21 Candidate"}
    </Badge>
  );
}
