"use client";

import { Anchor, Container, Group, Stack, Text, Title } from "@mantine/core";

import { StarAvatar } from "@jitaspace/ui";

import type { SystemLocation } from "~/lib/systemLocation";
import { TypeAnchor } from "~/components/Anchor";
import { InfoRow, SystemLocationRows } from "~/components/Celestial";
import { HoverPrefetchLink } from "~/components/Link";
import { formatDecimal, formatInteger } from "~/lib/format";

/** Everything the page shows, read on the server from our database. */
export interface StarInfo {
  name: string;
  type: { id: number; name: string };
  system: SystemLocation;
  ageYears: number;
  luminosity: number;
  /** In metres. */
  radius: number;
  spectralClass: string;
  /** In kelvin. */
  temperature: number;
  planets: { id: number; name: string }[];
}

export default function Page({ star }: Readonly<{ star: StarInfo }>) {
  return (
    <Container size="sm">
      <Stack>
        <Group gap="xl">
          <StarAvatar typeId={star.type.id} size="xl" radius={256} />
          <Title order={1} size="h3">
            {star.name}
          </Title>
        </Group>
        <SystemLocationRows system={star.system} />
        <InfoRow label="Star Type">
          <TypeAnchor typeId={star.type.id}>{star.type.name}</TypeAnchor>
        </InfoRow>
        <InfoRow label="Age">
          <Text>{formatDecimal(star.ageYears / 1e9)} billion years</Text>
        </InfoRow>
        <InfoRow label="Luminosity">
          <Text>{star.luminosity}</Text>
        </InfoRow>
        <InfoRow label="Radius">
          <Text>{formatInteger(Math.round(star.radius / 1000))} km</Text>
        </InfoRow>
        <InfoRow label="Spectral Class">
          <Text>{star.spectralClass}</Text>
        </InfoRow>
        <InfoRow label="Temperature">
          <Text>{formatInteger(star.temperature)} K</Text>
        </InfoRow>
        {star.planets.length > 0 && (
          <InfoRow label="Planets">
            <Group gap="sm">
              {star.planets.map(({ id, name }) => (
                <Anchor
                  key={id}
                  component={HoverPrefetchLink}
                  href={`/planet/${id}`}
                >
                  {name}
                </Anchor>
              ))}
            </Group>
          </InfoRow>
        )}
      </Stack>
    </Container>
  );
}
