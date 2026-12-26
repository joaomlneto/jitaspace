"use client";

import { useMemo, useState } from "react";
import { Alert, Chip, Group, Loader, Stack, Text } from "@mantine/core";

import type { CharacterFleetMembership } from "@jitaspace/hooks";
import { useCharacterFleets } from "@jitaspace/hooks";

import { CharacterNames } from "./CharacterNames";
import { FleetView } from "./FleetView";

/** The fleet of the user's characters, or a choice where they are in several. */
export function CurrentFleets() {
  const { memberships, characterIds, errors, isPending } = useCharacterFleets();
  const [selectedFleetId, setSelectedFleetId] = useState<number | null>(null);

  const fleets = useMemo(() => {
    const byFleet = new Map<number, CharacterFleetMembership[]>();
    for (const membership of memberships) {
      const id = membership.fleet.fleet_id;
      byFleet.set(id, [...(byFleet.get(id) ?? []), membership]);
    }
    return [...byFleet].map(([fleetId, members]) => ({ fleetId, members }));
  }, [memberships]);
  const current =
    fleets.find(({ fleetId }) => fleetId === selectedFleetId) ?? fleets[0];

  return (
    <Stack>
      {errors.length > 0 && (
        <Alert color="orange" title="Some characters could not be checked">
          EVE did not say whether these are in a fleet:{" "}
          <CharacterNames ids={errors.map(({ characterId }) => characterId)} />.
          Trying again every minute.
        </Alert>
      )}

      {/* A user multiboxing can have characters in different fleets. */}
      {fleets.length > 1 && current && (
        <Chip.Group
          value={String(current.fleetId)}
          onChange={(value) => setSelectedFleetId(Number(value))}
        >
          <Group gap="xs" role="group" aria-label="Fleet">
            {fleets.map(({ fleetId, members }) => (
              <Chip key={fleetId} value={String(fleetId)} variant="light">
                <CharacterNames
                  ids={members.map(({ characterId }) => characterId)}
                />
              </Chip>
            ))}
          </Group>
        </Chip.Group>
      )}

      {current && (
        <FleetView
          key={current.fleetId}
          fleetId={current.fleetId}
          memberships={current.members}
        />
      )}
      {!current && isPending && <Loader aria-label="Looking for your fleet" />}
      {!current && !isPending && errors.length < characterIds.length && (
        <Alert color="blue" title="Not in a fleet">
          <Text size="sm">
            <CharacterNames
              ids={characterIds.filter(
                (id) => !errors.some(({ characterId }) => characterId === id),
              )}
            />{" "}
            {characterIds.length - errors.length === 1 ? "is" : "are"} not in a
            fleet. Join or form one in EVE and it shows up here within a minute
            or so.
          </Text>
        </Alert>
      )}
    </Stack>
  );
}
