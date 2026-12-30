"use client";

import { Box, Group, Stack, Text, UnstyledButton } from "@mantine/core";

import { TypeAvatar } from "@jitaspace/eve-components";

import type { SharedFit } from "~/lib/fleet/share";
import classes from "~/components/Fleet/Fleet.module.css";
import { openFit } from "~/components/Fleet/openFit";

/** What a pilot offers to fly. Opens the fit, if they gave one. */
export function WaitlistShip({
  fit,
  shipType,
}: Readonly<{ fit: SharedFit; shipType: string | null }>) {
  const isFit = fit.items.length > 0;
  const ship = (
    <Group gap="xs" wrap="nowrap">
      <TypeAvatar typeId={fit.shipTypeId} size="sm" alt="" />
      <Stack gap={0}>
        <Text size="sm">{shipType ?? "…"}</Text>
        <Text
          size="xs"
          className={classes.secondary}
          td={isFit ? "underline" : undefined}
        >
          {isFit ? fit.name : "No fit given"}
        </Text>
      </Stack>
    </Group>
  );
  if (!isFit) return <Box p={4}>{ship}</Box>;
  return (
    <UnstyledButton
      className={classes.tile}
      title="View fit"
      onClick={() => openFit(fit)}
    >
      {ship}
    </UnstyledButton>
  );
}
