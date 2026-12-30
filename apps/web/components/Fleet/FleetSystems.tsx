"use client";

import { Card, Group, Stack, Text, Title } from "@mantine/core";

import { SolarSystemName } from "@jitaspace/eve-components";

import type { FleetRow } from "~/lib/fleet/rows";
import { SolarSystemAnchor } from "~/components/Anchor";
import { SolarSystemSecurityStatusBadge } from "~/components/Badge";
import { countBy } from "~/lib/fleet/rows";
import classes from "./Fleet.module.css";
import { PilotsPopover } from "./PilotsPopover";
import { UnknownPilots } from "./UnknownPilots";

const MAX_SYSTEMS = 10;

const pilots = (count: number) =>
  `${count} ${count === 1 ? "pilot" : "pilots"}`;

/** The systems with the most of the fleet in them. A count opens who is there. */
export function FleetSystems({ rows }: Readonly<{ rows: FleetRow[] }>) {
  const counts = countBy(rows, (row) => row.solarSystemId);
  const hidden = counts.length - MAX_SYSTEMS;
  return (
    <Card withBorder h="100%">
      <Stack gap="xs">
        <Title order={2} size="h5">
          Systems
        </Title>
        {counts.slice(0, MAX_SYSTEMS).map(({ id, count }) => (
          <Group key={id} justify="space-between" wrap="nowrap" gap="xs">
            <Group gap="xs" wrap="nowrap">
              <SolarSystemSecurityStatusBadge
                solarSystemId={id}
                size="sm"
                className={classes.whole}
              />
              <SolarSystemAnchor solarSystemId={id} size="sm">
                <SolarSystemName span inherit solarSystemId={id} />
              </SolarSystemAnchor>
            </Group>
            <PilotsPopover
              label="Pilots here"
              buttonLabel={`Show the ${pilots(count)} here`}
              rows={rows.filter((row) => row.solarSystemId === id)}
              detail="ship"
            >
              <Text size="sm" fw={500} td="underline">
                {pilots(count)}
              </Text>
            </PilotsPopover>
          </Group>
        ))}
        {hidden > 0 && (
          <Text size="xs" className={classes.secondary}>
            and {hidden} more
          </Text>
        )}
        <UnknownPilots
          known={counts.reduce((sum, { count }) => sum + count, 0)}
          total={rows.length}
        />
      </Stack>
    </Card>
  );
}
