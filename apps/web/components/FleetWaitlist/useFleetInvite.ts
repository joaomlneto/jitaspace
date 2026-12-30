"use client";

import { showNotification } from "@mantine/notifications";

import type { ESIScope } from "@jitaspace/esi-metadata";
import { postFleetsFleetIdMembers } from "@jitaspace/esi-client";
import { useAccessToken } from "@jitaspace/hooks";

export const WRITE_FLEET: ESIScope = "esi-fleets.write_fleet.v1";

/** What EVE said about an invite it did not send, if it said anything. */
function esiMessage(error: unknown): string {
  const said = (error as { response?: { data?: { error?: unknown } } } | null)
    ?.response?.data?.error;
  return typeof said === "string" && said
    ? `EVE answered: ${said}`
    : "EVE did not answer. Try again in a moment.";
}

/** Invites pilots as the fleet's boss, straight from this browser to ESI. */
export function useFleetInvite(fleetId: number, bossCharacterId?: number) {
  const { accessToken, authHeaders } = useAccessToken({
    characterId: bossCharacterId ?? 0,
    scopes: [WRITE_FLEET],
  });
  if (bossCharacterId === undefined || accessToken === null) return null;
  return async (characterId: number): Promise<boolean> => {
    try {
      // With no wing or squad named, EVE puts them in any squad with room.
      await postFleetsFleetIdMembers(
        fleetId,
        { character_id: characterId, role: "squad_member" },
        { ...authHeaders },
      );
      return true;
    } catch (error) {
      showNotification({
        color: "red",
        closeButtonProps: { "aria-label": "Dismiss" },
        title: "Invite not sent",
        message: esiMessage(error),
      });
      return false;
    }
  };
}
