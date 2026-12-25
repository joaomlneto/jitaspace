"use client";

import {
  Badge,
  Card,
  Group,
  Indicator,
  Stack,
  Text,
  Title,
} from "@mantine/core";

import { TypeAvatar, TypeName } from "@jitaspace/eve-components";
import { useTypes } from "@jitaspace/hooks";

import type { FleetRow } from "~/lib/fleet/rows";
import { GroupName } from "~/components/Text";
import { countBy, groupShips } from "~/lib/fleet/rows";
import classes from "./Fleet.module.css";
import { PilotsPopover } from "./PilotsPopover";
import { UnknownPilots } from "./UnknownPilots";

/** Every hull in the fleet, by ship class. A hull opens who is flying it. */
export function FleetShips({ rows }: Readonly<{ rows: FleetRow[] }>) {
  const counts = countBy(rows, (row) => row.shipTypeId);
  const { data: types } = useTypes(counts.map(({ id }) => id));
  const groups = groupShips(counts, (typeId) => types[typeId]?.group_id);

  return (
    <Card withBorder h="100%">
      <Stack gap="sm">
        <Title order={2} size="h5">
          Ships
        </Title>
        <Group gap="xl" align="flex-start">
          {groups.map(({ groupId, count, ships }) => (
            <Stack key={groupId ?? "unknown"} gap="xs">
              <Group gap="xs" className={classes.groupHeading}>
                <Text size="sm" fw={500}>
                  {groupId === undefined ? (
                    "Other"
                  ) : (
                    <GroupName span inherit groupId={groupId} />
                  )}
                </Text>
                <Badge variant="light" size="sm" className={classes.whole}>
                  {count}
                </Badge>
              </Group>
              <Group gap="md" align="flex-start">
                {ships.map((ship) => (
                  <PilotsPopover
                    key={ship.id}
                    label={`${ship.count} ${types[ship.id]?.name ?? "ship"} ${ship.count === 1 ? "pilot" : "pilots"}`}
                    rows={rows.filter((row) => row.shipTypeId === ship.id)}
                    detail="system"
                  >
                    <Stack gap={6} align="center">
                      <Indicator
                        label={ship.count}
                        size={20}
                        position="bottom-end"
                        color="dark"
                        withBorder
                      >
                        <TypeAvatar typeId={ship.id} size="lg" alt="" />
                      </Indicator>
                      <Text size="xs">
                        <TypeName span inherit typeId={ship.id} />
                      </Text>
                    </Stack>
                  </PilotsPopover>
                ))}
              </Group>
            </Stack>
          ))}
        </Group>
        <UnknownPilots
          known={counts.reduce((sum, { count }) => sum + count, 0)}
          total={rows.length}
        />
      </Stack>
    </Card>
  );
}
