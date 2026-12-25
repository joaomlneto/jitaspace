"use client";

import { useEffect, useMemo, useRef } from "react";

import { FLEET_SCOPE, useAccessToken } from "@jitaspace/hooks";

import type { FleetRoster, FleetShare, PilotInfo } from "~/lib/fleet/share";
import type { FleetSync } from "~/lib/fleet/syncClient";
import { startFleetSync } from "~/lib/fleet/syncClient";
import { useFleetSession, useFleetSettings } from "./fleetStore";
import { useFitChecks, useFleetFits } from "./useFleetFits";
import { useOwnPilot } from "./useOwnPilot";

export interface FleetCharacterSyncProps {
  characterId: number;
  fleetId: number;
  /** The fleet's structure, passed for its boss only. */
  roster?: FleetRoster;
}

/**
 * Takes part in the fleet for one of the user's characters while mounted. It
 * renders nothing: what it hears goes to `useFleetSession`, and what it tells
 * is decided by `useFleetSettings`.
 */
export function FleetCharacterSync({
  characterId,
  fleetId,
  roster,
}: Readonly<FleetCharacterSyncProps>) {
  const isSharing = useFleetSettings(
    (state) => state.sharingFleetId === fleetId,
  );
  const audience = useFleetSettings((state) => state.audience);
  const fields = useFleetSettings((state) => state.fields);
  const shareRoster = useFleetSettings((state) => state.shareRoster);
  const transport = useFleetSettings((state) => state.transport);
  const postedFits = useFleetSettings((state) => state.postedFits);
  const status = useFleetSession((state) => state.statuses[characterId]);
  const { setExchange, clearExchange, setStatus } = useFleetSession.getState();

  const { accessToken } = useAccessToken({
    characterId,
    scopes: [FLEET_SCOPE],
  });
  const own = useOwnPilot(characterId);
  const missing = useFitChecks(characterId, useFleetFits(fleetId));

  const fitChecks: PilotInfo["fitChecks"] = Object.fromEntries(
    // The most a share may hold (see `pilotInfoSchema`).
    Object.entries(missing)
      .slice(0, 100)
      .map(([key, skills]) => [
        key,
        { canFly: skills.length === 0, missingSkills: skills.length },
      ]),
  );
  const pilot: PilotInfo = { audience, status, ...own, fitChecks };

  const fits = useMemo(
    () =>
      postedFits
        .filter(
          (posted) =>
            posted.fleetId === fleetId && posted.characterId === characterId,
        )
        .map(({ fit }) => fit),
    [postedFits, fleetId, characterId],
  );
  // A field is sent only if it is ticked, so nothing here can widen what the
  // user agreed to.
  const share: FleetShare = {
    ...(isSharing && {
      pilot: {
        audience,
        status,
        ...(fields.online && { online: pilot.online }),
        ...(fields.ship && { ship: pilot.ship }),
        ...(fields.location && { location: pilot.location }),
        ...(fields.fitChecks && { fitChecks }),
      },
      ...(shareRoster && { roster }),
    }),
    ...(fits.length > 0 && { fits }),
  };

  const token = useRef(accessToken);
  useEffect(() => {
    token.current = accessToken;
  }, [accessToken]);

  const sync = useRef<FleetSync | null>(null);
  useEffect(() => {
    const started = startFleetSync({
      characterId,
      direct: transport === "direct",
      accessToken: () => token.current,
      onUpdate: (update) => setExchange(characterId, update),
    });
    sync.current = started;
    // Closing the page takes the share back at once instead of letting it
    // expire.
    const onPageHide = () => started.withdraw();
    globalThis.addEventListener("pagehide", onPageHide);
    return () => {
      globalThis.removeEventListener("pagehide", onPageHide);
      started.stop();
      clearExchange(characterId);
    };
  }, [characterId, fleetId, transport, setExchange, clearExchange]);

  // Compared by content: the objects are new on every render.
  const shareJson = JSON.stringify(share);
  useEffect(() => {
    sync.current?.setShare(JSON.parse(shareJson) as FleetShare);
  }, [shareJson, characterId, fleetId, transport]);

  const pilotJson = JSON.stringify(pilot);
  useEffect(() => {
    setExchange(characterId, { pilot: JSON.parse(pilotJson) as PilotInfo });
  }, [pilotJson, characterId, fleetId, transport, setExchange]);

  // "Ready" was said to this fleet, not to the next one.
  useEffect(
    () => () => setStatus(characterId, undefined),
    [characterId, fleetId, setStatus],
  );

  return null;
}
