"use client";

import { Container, Group, Stack, Text, Title } from "@mantine/core";

import { TypeAvatar } from "@jitaspace/eve-components";
import { sanitizeFormattedEveString } from "@jitaspace/tiptap-eve";
import { CorporationAvatar, RaceAvatar } from "@jitaspace/ui";

import { CorporationAnchor, RaceAnchor, TypeAnchor } from "~/components/Anchor";
import { InfoRow } from "~/components/Celestial";
import { MailMessageViewer } from "~/components/EveMail";
import { characterAttributes } from "~/components/Skills";

/** Everything the page shows, read on the server from our database. */
export interface BloodlineInfo {
  name: string;
  description: string;
  corporation: { id: number; name: string };
  race: { id: number; name: string; factionId: number | null };
  /** The corvette; null for a bloodline without one. */
  ship: { id: number; name: string } | null;
  attributes: Record<(typeof characterAttributes)[number], number>;
}

export default function Page({
  bloodline,
}: Readonly<{ bloodline: BloodlineInfo }>) {
  const { corporation, race, ship } = bloodline;
  return (
    <Container size="sm">
      <Stack>
        <Title order={1} size="h3">
          {bloodline.name}
        </Title>
        {bloodline.description && (
          <MailMessageViewer
            content={sanitizeFormattedEveString(bloodline.description)}
          />
        )}
        <InfoRow label="Corporation">
          <Group wrap="nowrap">
            <CorporationAvatar corporationId={corporation.id} />
            <CorporationAnchor corporationId={corporation.id}>
              {corporation.name}
            </CorporationAnchor>
          </Group>
        </InfoRow>
        <InfoRow label="Race">
          <Group wrap="nowrap">
            <RaceAvatar factionId={race.factionId?.toString()} />
            <RaceAnchor raceId={race.id}>{race.name}</RaceAnchor>
          </Group>
        </InfoRow>
        {ship && (
          <InfoRow label="Corvette">
            <Group wrap="nowrap">
              <TypeAvatar typeId={ship.id} radius="xl" />
              <TypeAnchor typeId={ship.id}>{ship.name}</TypeAnchor>
            </Group>
          </InfoRow>
        )}
        {characterAttributes.map((attribute) => (
          <InfoRow
            key={attribute}
            label={attribute.charAt(0).toUpperCase() + attribute.slice(1)}
          >
            <Text>{bloodline.attributes[attribute]}</Text>
          </InfoRow>
        ))}
      </Stack>
    </Container>
  );
}
