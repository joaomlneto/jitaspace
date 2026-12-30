"use client";

import { useMemo } from "react";

import {
  useGetCharactersCharacterIdLocation,
  useGetCharactersCharacterIdOnline,
  useGetCharactersCharacterIdShip,
} from "@jitaspace/esi-client";
import { useAccessToken } from "@jitaspace/hooks";

import type { PilotInfo } from "~/lib/fleet/share";

/**
 * ESI caches a character's ship and location for 5 seconds, but its
 * `char-location` rate limit is smaller than the fleet one, so these are read
 * half as often: about 390 of its 1,200 tokens every 15 minutes.
 */
const POSITION_INTERVAL_MS = 10 * 1000;
/** ESI caches the online status for a minute. */
const ONLINE_INTERVAL_MS = 60 * 1000;

/** One of the user's own characters, as far as its granted scopes tell. */
export function useOwnPilot(
  characterId: number,
): Pick<PilotInfo, "online" | "ship" | "location"> {
  const locationToken = useAccessToken({
    characterId,
    scopes: ["esi-location.read_location.v1"],
  });
  const shipToken = useAccessToken({
    characterId,
    scopes: ["esi-location.read_ship_type.v1"],
  });
  const onlineToken = useAccessToken({
    characterId,
    scopes: ["esi-location.read_online.v1"],
  });
  const poll = (accessToken: string | null, refetchInterval: number) => ({
    query: {
      enabled: accessToken !== null,
      refetchInterval,
      // EVE is usually in front of the browser.
      refetchIntervalInBackground: true,
    },
  });

  const location = useGetCharactersCharacterIdLocation(
    characterId,
    { ...locationToken.authHeaders },
    poll(locationToken.accessToken, POSITION_INTERVAL_MS),
  ).data?.data;
  const ship = useGetCharactersCharacterIdShip(
    characterId,
    { ...shipToken.authHeaders },
    poll(shipToken.accessToken, POSITION_INTERVAL_MS),
  ).data?.data;
  const online = useGetCharactersCharacterIdOnline(
    characterId,
    { ...onlineToken.authHeaders },
    poll(onlineToken.accessToken, ONLINE_INTERVAL_MS),
  ).data?.data;

  return useMemo(
    () => ({
      online: online?.online,
      ship: ship && {
        typeId: ship.ship_type_id,
        name: ship.ship_name.slice(0, 100),
      },
      location: location && {
        solarSystemId: location.solar_system_id,
        stationId: location.station_id,
        structureId: location.structure_id,
      },
    }),
    [online, ship, location],
  );
}
