"use client";

import { showNotification } from "@mantine/notifications";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { FLEET_SCOPE, useAccessToken } from "@jitaspace/hooks";

import type { LeaderAction } from "~/lib/fleet/waitlist";
import { WAITLIST_INTERVAL_MS } from "~/lib/fleet/waitlist";
import { leaderRequest } from "~/lib/fleet/waitlistClient";

/**
 * The waitlist of a fleet that one of the user's characters leads. `inFleet` is
 * who ESI says is in the fleet, and so no longer waiting to join it.
 */
export function useFleetWaitlist(
  fleetId: number,
  characterId: number,
  inFleet?: number[],
) {
  const { accessToken } = useAccessToken({
    characterId,
    scopes: [FLEET_SCOPE],
  });
  const queryClient = useQueryClient();
  const queryKey = ["fleet-waitlist", fleetId, characterId];

  const { data, error } = useQuery({
    queryKey,
    queryFn: () =>
      leaderRequest(accessToken ?? "", { action: "read", inFleet }),
    enabled: accessToken !== null,
    refetchInterval: WAITLIST_INTERVAL_MS,
    // EVE is usually in front of the browser.
    refetchIntervalInBackground: true,
    // The next read is seconds away anyway.
    retry: false,
  });
  const { mutateAsync, isPending } = useMutation({
    mutationFn: (action: LeaderAction) =>
      leaderRequest(accessToken ?? "", action),
    // A read already on its way would put back what this changes.
    onMutate: () => queryClient.cancelQueries({ queryKey }),
    onSuccess: (waitlist) => queryClient.setQueryData(queryKey, waitlist),
    onError: async (failure) => {
      showNotification({
        color: "red",
        closeButtonProps: { "aria-label": "Dismiss" },
        title: "That did not work",
        message: failure.message,
      });
      await queryClient.invalidateQueries({ queryKey });
    },
  });

  return {
    /** `undefined` until the first answer, `null` when there is none. */
    waitlist: data,
    error,
    isPending,
    /** Whether it worked. When it did not, the user has been told. */
    act: (action: LeaderAction): Promise<boolean> =>
      mutateAsync(action).then(
        () => true,
        () => false,
      ),
  };
}
