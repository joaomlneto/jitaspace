"use client";

import { Card, Group, Stack, Text, Title } from "@mantine/core";

import type { FleetFit } from "./useFleetFits";
import type { FleetRow } from "~/lib/fleet/rows";
import classes from "./Fleet.module.css";
import { PostedFitCard } from "./PostedFitCard";
import { PostFit } from "./PostFit";
import { ScanShipButton } from "./ScanShipButton";

export interface FleetFitsPanelProps {
  fleetId: number;
  /** The user's own characters in the fleet. */
  characterIds: number[];
  fits: FleetFit[];
  rows: FleetRow[];
}

/** Fits the fleet's pilots posted for each other, and who can fly them. */
export function FleetFitsPanel({
  fleetId,
  characterIds,
  fits,
  rows,
}: Readonly<FleetFitsPanelProps>) {
  return (
    <Card withBorder>
      <Stack gap="md">
        <Group justify="space-between">
          <Title order={2} size="h5">
            Fits
          </Title>
          <ScanShipButton fleetId={fleetId} characterIds={characterIds} />
        </Group>
        <PostFit fleetId={fleetId} characterIds={characterIds} />
        {fits.length === 0 && (
          <Text size="sm" className={classes.secondary}>
            No fits posted yet. When someone posts one, everyone here sees
            whether they can fly it.
          </Text>
        )}
        {fits.map((posted) => (
          <PostedFitCard
            key={posted.key}
            posted={posted}
            fits={fits}
            rows={rows}
            characterIds={characterIds}
          />
        ))}
      </Stack>
    </Card>
  );
}
