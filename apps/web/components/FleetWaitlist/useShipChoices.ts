"use client";

import { useMemo } from "react";

import { useGetCharactersCharacterIdShip } from "@jitaspace/esi-client";
import {
  useAccessToken,
  useEsiNameLookup,
  useMultipleCharacterFittings,
} from "@jitaspace/hooks";

import type { SharedFit } from "~/lib/fleet/share";
import { toSharedFit } from "~/lib/fleet/fits";
import { READ_SHIP } from "./signUpScopes";

/** What a character can sign up with: saved fits, their ship, or what they had. */
export function useShipChoices(characterId: number, current?: SharedFit) {
  const { accessToken, authHeaders } = useAccessToken({
    characterId,
    scopes: [READ_SHIP],
  });
  const ship = useGetCharactersCharacterIdShip(
    characterId,
    { ...authHeaders },
    { query: { enabled: accessToken !== null, refetchInterval: 15_000 } },
  ).data?.data;
  const subjectIds = useMemo(() => [characterId], [characterId]);
  const { data: fittings, isLoading } = useMultipleCharacterFittings({
    subjectIds,
  });
  const names = useEsiNameLookup(
    [
      ...new Set([
        ...fittings.map((fit) => fit.ship_type_id),
        ...(ship ? [ship.ship_type_id] : []),
        ...(current ? [current.shipTypeId] : []),
      ]),
    ].map((id) => ({ id, category: "inventory_type" as const })),
  );
  const shipName = (typeId: number) =>
    names[typeId.toString()]?.value?.name ?? "…";
  const describe = (fit: SharedFit) =>
    fit.items.length > 0
      ? `${fit.name} (${shipName(fit.shipTypeId)})`
      : `${shipName(fit.shipTypeId)}, no fit`;

  const choices = new Map<string, { label: string; fit: SharedFit }>();
  if (current) {
    choices.set("kept", {
      label: `Keep ${describe(current)}`,
      fit: current,
    });
  }
  if (ship) {
    // Only the hull: ESI does not say how the ship you are in is fitted.
    const fit = {
      id: "current-ship",
      name: "",
      shipTypeId: ship.ship_type_id,
      items: [],
    };
    choices.set("ship", {
      label: `The ship you are in: ${describe(fit)}`,
      fit,
    });
  }
  for (const fitting of fittings) {
    const fit = toSharedFit(fitting);
    choices.set(`fit-${fit.id}`, { label: describe(fit), fit });
  }
  return { choices, isLoading };
}
