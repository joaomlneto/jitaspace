"use client";

import { Button, Menu } from "@mantine/core";
import { showNotification } from "@mantine/notifications";

import type { ESIScope } from "@jitaspace/esi-metadata";
import type { FittingItemFlag } from "@jitaspace/hooks";
import { usePostCharactersCharacterIdFittings } from "@jitaspace/esi-client";
import { EveEntityName } from "@jitaspace/eve-components";
import { useAuthStore } from "@jitaspace/hooks";

import type { SharedFit } from "~/lib/fleet/share";
import { useHasScope } from "./useHasScope";

const WRITE_FITTINGS: ESIScope = "esi-fittings.write_fittings.v1";

/** Saves a posted fit to one of the user's characters, in EVE itself. */
export function SaveToEve({
  fit,
  characterIds,
}: Readonly<{ fit: SharedFit; characterIds: number[] }>) {
  const characters = useAuthStore((state) => state.characters);
  const hasScope = useHasScope();
  const { mutate, isPending } = usePostCharactersCharacterIdFittings();
  const able = characterIds.filter((id) => hasScope(id, WRITE_FITTINGS));
  if (able.length === 0) return null;

  const save = (characterId: number) => {
    mutate(
      {
        character_id: characterId,
        headers: {
          Authorization: `Bearer ${characters[characterId]?.accessToken ?? ""}`,
        } as Record<string, string>,
        data: {
          // ESI's own limit.
          name: fit.name.slice(0, 50),
          description: "",
          ship_type_id: fit.shipTypeId,
          items: fit.items.map((item) => ({
            type_id: item.typeId,
            flag: item.flag as FittingItemFlag,
            quantity: item.quantity,
          })),
        },
      },
      {
        onSuccess: () => {
          showNotification({
            title: "Fit saved",
            message: `"${fit.name}" is in your saved fittings in EVE.`,
          });
        },
        onError: () => {
          showNotification({
            color: "red",
            title: "Fit not saved",
            message: "EVE did not accept the fit. Try again in a moment.",
          });
        },
      },
    );
  };

  const [only] = able;
  if (able.length === 1 && only !== undefined) {
    return (
      <Button
        size="compact-sm"
        variant="default"
        loading={isPending}
        onClick={() => save(only)}
      >
        Save to EVE
      </Button>
    );
  }
  return (
    <Menu>
      <Menu.Target>
        <Button size="compact-sm" variant="default" loading={isPending}>
          Save to EVE
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        {able.map((characterId) => (
          <Menu.Item key={characterId} onClick={() => save(characterId)}>
            <EveEntityName
              span
              inherit
              entityId={characterId}
              category="character"
            />
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}
