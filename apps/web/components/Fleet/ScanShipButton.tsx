"use client";

import { useState } from "react";
import { Alert, Button, Loader, Modal } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";

import type { ScannableShip } from "~/components/ShipScanner/readShips";
import { ShipScanner } from "~/components/ShipScanner/ShipScanner";
import { MAX_POSTED_FITS } from "~/lib/fleet/share";
import { useFleetSettings } from "./fleetStore";

async function fetchShips(): Promise<ScannableShip[]> {
  const response = await fetch("/api/ship-scanner/ships");
  if (!response.ok) throw new Error(`Ships answered ${response.status}`);
  return (await response.json()) as ScannableShip[];
}

/** Merges ship scans into a fit, and posts it to the fleet. */
export function ScanShipButton({
  fleetId,
  characterIds,
}: Readonly<{ fleetId: number; characterIds: number[] }>) {
  const [isOpen, setIsOpen] = useState(false);
  const postedFits = useFleetSettings((state) => state.postedFits);
  const postFit = useFleetSettings((state) => state.postFit);
  const { data: ships, error } = useQuery({
    queryKey: ["scannable-ships"],
    queryFn: fetchShips,
    enabled: isOpen,
    staleTime: Number.POSITIVE_INFINITY,
  });
  // Whichever of the user's characters still has room for a fit.
  const characterId = characterIds.find(
    (id) =>
      postedFits.filter(
        (posted) => posted.fleetId === fleetId && posted.characterId === id,
      ).length < MAX_POSTED_FITS,
  );

  return (
    <>
      <Button size="xs" variant="default" onClick={() => setIsOpen(true)}>
        Scan a ship
      </Button>
      <Modal
        opened={isOpen}
        onClose={() => setIsOpen(false)}
        title="Scan a ship"
        size="lg"
        closeButtonProps={{ "aria-label": "Close" }}
      >
        {ships && (
          <ShipScanner
            ships={ships}
            actions={(fit) => (
              <Button
                disabled={characterId === undefined}
                onClick={() => {
                  if (characterId === undefined) return;
                  postFit({
                    fleetId,
                    characterId,
                    fit: { ...fit, id: `scan-${crypto.randomUUID()}` },
                  });
                  setIsOpen(false);
                }}
              >
                {characterId === undefined
                  ? "Remove a posted fit first"
                  : "Post to the fleet"}
              </Button>
            )}
          />
        )}
        {!ships &&
          (error ? (
            <Alert color="orange" title="The ships could not be loaded">
              Close this and try again in a moment.
            </Alert>
          ) : (
            <Loader aria-label="Loading the ships" />
          ))}
      </Modal>
    </>
  );
}
