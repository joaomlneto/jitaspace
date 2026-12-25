"use client";

import { useMemo, useState } from "react";
import { Button, Group, Select, Stack } from "@mantine/core";

import type { ESIScope } from "@jitaspace/esi-metadata";
import {
  useEsiNameLookup,
  useMultipleCharacterFittings,
} from "@jitaspace/hooks";

import { toSharedFit } from "~/lib/fleet/fits";
import { MAX_POSTED_FITS } from "~/lib/fleet/share";
import { useFleetSettings } from "./fleetStore";
import { GrantAccessButton } from "./GrantAccessButton";
import { useHasScope } from "./useHasScope";

const READ_FITTINGS: ESIScope = "esi-fittings.read_fittings.v1";

/** Pick one of the user's saved fittings and post it to the fleet. */
export function PostFit({
  fleetId,
  characterIds,
}: Readonly<{ fleetId: number; characterIds: number[] }>) {
  const [selected, setSelected] = useState<string | null>(null);
  const { data: fittings, isLoading } = useMultipleCharacterFittings({
    subjectIds: characterIds,
  });
  const postedFits = useFleetSettings((state) => state.postedFits);
  const postFit = useFleetSettings((state) => state.postFit);
  const hasScope = useHasScope();
  const withoutAccess = characterIds.filter(
    (characterId) => !hasScope(characterId, READ_FITTINGS),
  );

  const nameEntries = useMemo(
    () => [
      ...characterIds.map((id) => ({ id, category: "character" as const })),
      ...[...new Set(fittings.map((fit) => fit.ship_type_id))].map((id) => ({
        id,
        category: "inventory_type" as const,
      })),
    ],
    [characterIds, fittings],
  );
  const names = useEsiNameLookup(nameEntries);
  const nameOf = (id: number) => names[id.toString()]?.value?.name ?? "…";

  const postedCount = (characterId: number) =>
    postedFits.filter(
      (posted) =>
        posted.fleetId === fleetId && posted.characterId === characterId,
    ).length;
  const isPosted = (characterId: number, fitId: string) =>
    postedFits.some(
      (posted) =>
        posted.fleetId === fleetId &&
        posted.characterId === characterId &&
        posted.fit.id === fitId,
    );

  const options = characterIds.map((characterId) => ({
    group: nameOf(characterId),
    items: fittings
      .filter(
        (fit) =>
          fit.subjectId === characterId &&
          !isPosted(characterId, String(fit.fitting_id)),
      )
      .map((fit) => ({
        value: `${characterId}/${fit.fitting_id}`,
        label: `${fit.name} (${nameOf(fit.ship_type_id)})`,
      })),
  }));
  const fitting = fittings.find(
    (fit) => `${fit.subjectId}/${fit.fitting_id}` === selected,
  );
  const isFull =
    fitting !== undefined && postedCount(fitting.subjectId) >= MAX_POSTED_FITS;

  return (
    <Stack gap="xs" align="flex-start">
      {withoutAccess.length < characterIds.length && (
        <Group align="flex-end" gap="xs" w="100%">
          <Select
            style={{ flex: 1 }}
            label="Post one of your saved fittings"
            description={`Everyone in the fleet with this page open can see it. Up to ${MAX_POSTED_FITS} per character.`}
            placeholder={isLoading ? "Loading your fittings" : "Pick a fitting"}
            nothingFoundMessage="No saved fittings"
            data={options}
            value={selected}
            onChange={setSelected}
            searchable
            clearable
            error={
              isFull &&
              `This character already has ${MAX_POSTED_FITS} fits posted. Remove one first.`
            }
          />
          <Button
            disabled={!fitting || isFull}
            onClick={() => {
              if (!fitting) return;
              postFit({
                fleetId,
                characterId: fitting.subjectId,
                fit: toSharedFit(fitting),
              });
              setSelected(null);
            }}
          >
            Post
          </Button>
        </Group>
      )}
      {withoutAccess.map((characterId) => (
        <GrantAccessButton
          key={characterId}
          characterId={characterId}
          scopes={[READ_FITTINGS]}
          label="Grant access to fittings"
        />
      ))}
    </Stack>
  );
}
