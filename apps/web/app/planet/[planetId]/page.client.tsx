"use client";

import { Container, Group, Stack, Text, Title } from "@mantine/core";

import { TypeAvatar } from "@jitaspace/eve-components";
import { Position3DText } from "@jitaspace/ui";

import type { SystemLocation } from "~/lib/systemLocation";
import { TypeAnchor } from "~/components/Anchor";
import { InfoRow, SystemLocationRows } from "~/components/Celestial";

/** Everything the page shows, read on the server from our database. */
export interface PlanetInfo {
  name: string;
  type: { id: number; name: string };
  system: SystemLocation;
  moonCount: number;
  beltCount: number;
  /** Labelled measurements, already formatted. Unknown ones are left out. */
  measurements: { label: string; value: string }[];
  position: number[] | null;
}

export default function Page({ planet }: Readonly<{ planet: PlanetInfo }>) {
  const { type, position } = planet;
  return (
    <Container size="sm">
      <Stack>
        <Group gap="xl">
          <TypeAvatar typeId={type.id} size="xl" radius={256} />
          <Title order={1} size="h3">
            {planet.name}
          </Title>
        </Group>
        <SystemLocationRows system={planet.system} />
        <InfoRow label="Planet Type">
          <TypeAnchor typeId={type.id}>{type.name}</TypeAnchor>
        </InfoRow>
        <InfoRow label="Moons">
          <Text>{planet.moonCount}</Text>
        </InfoRow>
        <InfoRow label="Asteroid Belts">
          <Text>{planet.beltCount}</Text>
        </InfoRow>
        {planet.measurements.map(({ label, value }) => (
          <InfoRow key={label} label={label}>
            <Text>{value}</Text>
          </InfoRow>
        ))}
        {position && (
          <InfoRow label="Position">
            <Position3DText size="xs" position={position} />
          </InfoRow>
        )}
      </Stack>
    </Container>
  );
}
