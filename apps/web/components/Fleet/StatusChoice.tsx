"use client";

import { Chip, Group } from "@mantine/core";

import { EveEntityAvatar, EveEntityName } from "@jitaspace/eve-components";

import { useFleetSession } from "./fleetStore";

/** Whether one of the user's characters is ready, for the fleet to see. */
export function StatusChoice({
  characterId,
  disabled,
}: Readonly<{ characterId: number; disabled: boolean }>) {
  const status = useFleetSession((state) => state.statuses[characterId]);
  const setStatus = useFleetSession((state) => state.setStatus);
  return (
    <Group gap="xs">
      <EveEntityAvatar
        entityId={characterId}
        category="character"
        size="sm"
        alt=""
      />
      <EveEntityName
        span
        size="sm"
        entityId={characterId}
        category="character"
      />
      <Chip.Group
        value={status ?? "none"}
        onChange={(value) => {
          setStatus(characterId, value === "none" ? undefined : value);
        }}
      >
        <Group gap={4}>
          {/* `light`: on the red themes a filled chip's label is too faint. */}
          <Chip value="ready" size="xs" variant="light" disabled={disabled}>
            Ready
          </Chip>
          <Chip value="not_ready" size="xs" variant="light" disabled={disabled}>
            Not ready
          </Chip>
          <Chip value="none" size="xs" variant="light" disabled={disabled}>
            Not saying
          </Chip>
        </Group>
      </Chip.Group>
    </Group>
  );
}
