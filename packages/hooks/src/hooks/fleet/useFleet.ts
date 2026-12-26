"use client";

import type {
  GetFleetsFleetIdMembersQueryResponse,
  GetFleetsFleetIdQueryResponse,
  GetFleetsFleetIdWingsQueryResponse,
} from "@jitaspace/esi-client";
import {
  useGetFleetsFleetId,
  useGetFleetsFleetIdMembers,
  useGetFleetsFleetIdWings,
} from "@jitaspace/esi-client";

import { useAccessToken } from "../auth";
import {
  FLEET_MEMBERS_REFETCH_INTERVAL_MS,
  FLEET_SCOPE,
  FLEET_SETTINGS_REFETCH_INTERVAL_MS,
} from "./constants";

export type FleetSettings = GetFleetsFleetIdQueryResponse;
export type FleetMember = GetFleetsFleetIdMembersQueryResponse[number];
export type FleetWing = GetFleetsFleetIdWingsQueryResponse[number];

/**
 * Everything ESI says about a fleet: its settings and message of the day, its
 * wings and squads, and every member's ship, system and role.
 *
 * ESI answers only the fleet's boss, and refuses everyone else in the fleet.
 * So pass the boss's character id, and only when it is one of the user's own
 * logged-in characters. With `undefined` for either id nothing is requested.
 */
export function useFleet(fleetId?: number, bossCharacterId?: number) {
  const { accessToken, authHeaders } = useAccessToken({
    characterId: bossCharacterId,
    scopes: [FLEET_SCOPE],
  });
  const enabled =
    fleetId !== undefined &&
    bossCharacterId !== undefined &&
    accessToken !== null;
  const queryOptions = (refetchInterval: number) => ({
    query: { enabled, refetchInterval, refetchIntervalInBackground: true },
  });

  const settings = useGetFleetsFleetId(
    fleetId,
    { ...authHeaders },
    queryOptions(FLEET_SETTINGS_REFETCH_INTERVAL_MS),
  );
  const members = useGetFleetsFleetIdMembers(
    fleetId,
    { ...authHeaders },
    queryOptions(FLEET_MEMBERS_REFETCH_INTERVAL_MS),
  );
  const wings = useGetFleetsFleetIdWings(
    fleetId,
    { ...authHeaders },
    queryOptions(FLEET_SETTINGS_REFETCH_INTERVAL_MS),
  );

  return {
    settings: enabled ? settings.data?.data : undefined,
    members: enabled ? members.data?.data : undefined,
    wings: enabled ? wings.data?.data : undefined,
    isLoading: settings.isLoading || members.isLoading || wings.isLoading,
    error: members.error ?? settings.error ?? wings.error,
  };
}
