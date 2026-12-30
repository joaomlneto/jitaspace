"use client";

import { Button, Card, Group, Stack, Text, Title } from "@mantine/core";

import { EveEntityName, TypeAvatar, TypeName } from "@jitaspace/eve-components";

import type { FleetFit } from "./useFleetFits";
import type { FleetRow } from "~/lib/fleet/rows";
import { TypeAnchor } from "~/components/Anchor";
import classes from "./Fleet.module.css";
import { useFleetSettings } from "./fleetStore";
import { FleetVerdict } from "./FleetVerdict";
import { openFit } from "./openFit";
import { OwnVerdict } from "./OwnVerdict";
import { SaveToEve } from "./SaveToEve";

/** A fit a pilot posted, what can be done with it, and who can fly it. */
export function PostedFitCard({
  posted,
  fits,
  rows,
  characterIds,
}: Readonly<{
  posted: FleetFit;
  /** Every fit posted, so their skills are looked up together. */
  fits: FleetFit[];
  rows: FleetRow[];
  /** The user's own characters in the fleet. */
  characterIds: number[];
}>) {
  const withdrawFit = useFleetSettings((state) => state.withdrawFit);
  const { key, ownerId, fit } = posted;
  return (
    <Card withBorder padding="sm">
      <Stack gap="xs">
        <Group justify="space-between" align="flex-start">
          <Group gap="sm" wrap="nowrap">
            <TypeAvatar typeId={fit.shipTypeId} size="md" alt="" />
            <Stack gap={0}>
              <Title order={3} size="sm">
                {fit.name}
              </Title>
              <Text size="xs" className={classes.secondary}>
                <TypeAnchor inherit typeId={fit.shipTypeId}>
                  <TypeName span inherit typeId={fit.shipTypeId} />
                </TypeAnchor>
                {" · posted by "}
                <EveEntityName
                  span
                  inherit
                  entityId={ownerId}
                  category="character"
                />
              </Text>
            </Stack>
          </Group>
          <Group gap="xs">
            <Button
              size="compact-sm"
              variant="default"
              onClick={() => openFit(fit)}
            >
              View
            </Button>
            {characterIds.includes(ownerId) ? (
              <Button
                size="compact-sm"
                variant="default"
                onClick={() => withdrawFit(ownerId, fit.id)}
              >
                Remove
              </Button>
            ) : (
              <SaveToEve fit={fit} characterIds={characterIds} />
            )}
          </Group>
        </Group>
        <FleetVerdict fitKey={key} rows={rows} />
        {characterIds.map((characterId) => (
          <OwnVerdict
            key={characterId}
            characterId={characterId}
            fit={posted}
            fits={fits}
          />
        ))}
      </Stack>
    </Card>
  );
}
