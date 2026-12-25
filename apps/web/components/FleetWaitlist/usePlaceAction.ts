"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useAccessToken } from "@jitaspace/hooks";

import type { PilotAction } from "~/lib/fleet/waitlist";
import { pilotRequest } from "~/lib/fleet/waitlistClient";

export const placeKey = (code: string, characterId: number) => [
  "waitlist-place",
  code,
  characterId,
];

export const summaryKey = (code: string) => ["waitlist-summary", code];

/** Signs a character up, changes what they fly, or takes them off. */
export function usePlaceAction(code: string, characterId: number) {
  const { accessToken } = useAccessToken({ characterId });
  const queryClient = useQueryClient();
  const queryKey = placeKey(code, characterId);
  return useMutation({
    mutationFn: (action: PilotAction) =>
      pilotRequest(code, accessToken ?? "", action),
    // A read already on its way would put back what this changes.
    onMutate: () => queryClient.cancelQueries({ queryKey }),
    onSuccess: async (entry) => {
      queryClient.setQueryData(queryKey, entry);
      await queryClient.invalidateQueries({ queryKey: summaryKey(code) });
    },
  });
}
