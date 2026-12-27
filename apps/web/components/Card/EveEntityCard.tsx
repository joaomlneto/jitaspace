"use client";

import type { CardProps } from "@mantine/core";
import { memo } from "react";
import {
  Group,
  Paper,
  Text,
  useMantineColorScheme,
  useMantineTheme,
} from "@mantine/core";

import type { EntityCardVariant } from "@jitaspace/ui";
import { EveEntityAvatar } from "@jitaspace/eve-components";
import { useEsiName } from "@jitaspace/hooks";

import { AllianceCard } from "./AllianceCard";
import { CharacterCard } from "./CharacterCard";
import { CorporationCard } from "./CorporationCard";

interface EveEntityCardProps {
  entityId: string | number;
  variant?: EntityCardVariant;
  /** Passed to the card frame, e.g. `withBorder={false}` to embed it. */
  cardProps?: Omit<CardProps, "children">;
}

/**
 * The card for any entity id: the alliance, corporation or character card once
 * its category is known, else its avatar and name.
 */
export const EveEntityCard = memo(
  ({ entityId, variant, cardProps }: EveEntityCardProps) => {
    const { name, category } = useEsiName(entityId);
    const theme = useMantineTheme();
    const { colorScheme } = useMantineColorScheme();
    const id = Number(entityId);
    const card = { variant, cardProps };

    if (category === "alliance")
      return <AllianceCard allianceId={id} {...card} />;
    if (category === "corporation")
      return <CorporationCard corporationId={id} {...card} />;
    if (category === "character")
      return <CharacterCard characterId={id} {...card} />;

    return (
      <Paper
        radius="md"
        withBorder
        p="lg"
        style={{
          backgroundColor:
            colorScheme === "dark" ? theme.colors.dark[8] : theme.white,
        }}
      >
        <Group>
          <EveEntityAvatar
            entityId={entityId}
            size="xl"
            radius="md"
            mx="auto"
          />
        </Group>
        <Text ta="center" fz="lg" fw={500} mt="md">
          {name}
        </Text>
      </Paper>
    );
  },
);
EveEntityCard.displayName = "EveEntityCard";
