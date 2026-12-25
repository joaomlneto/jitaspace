"use client";

import type { ReactNode } from "react";
import { Group, Skeleton, Text, Title } from "@mantine/core";

import type { CharactersCharacterIdAttributesGet } from "@jitaspace/esi-client";
import type { EveIconProps } from "@jitaspace/eve-icons";
import { EveEntityName } from "@jitaspace/eve-components";
import {
  CharismaAttributeSmallIcon,
  IntelligenceAttributeSmallIcon,
  MemoryAttributeSmallIcon,
  PerceptionAttributeSmallIcon,
  WillpowerAttributeSmallIcon,
} from "@jitaspace/eve-icons";
import { CharacterAvatar } from "@jitaspace/ui";

import type { CharacterAttribute } from "~/lib/skillTraining";
import { CharacterAnchor } from "~/components/Anchor";
import { HeroCard, HeroStat } from "~/components/EntityPage";
import { formatDate, formatInteger, formatRelative } from "~/lib/format";
import {
  CHARACTER_ATTRIBUTE_LABELS,
  CHARACTER_ATTRIBUTES,
} from "~/lib/skillTraining";

const ATTRIBUTE_ICONS: Record<
  CharacterAttribute,
  (props: EveIconProps) => ReactNode
> = {
  charisma: CharismaAttributeSmallIcon,
  intelligence: IntelligenceAttributeSmallIcon,
  memory: MemoryAttributeSmallIcon,
  perception: PerceptionAttributeSmallIcon,
  willpower: WillpowerAttributeSmallIcon,
};

/** A value still loading (undefined) holds its place; a failed one is a dash. */
function Value({
  isLoading,
  children,
}: Readonly<{ isLoading: boolean; children?: ReactNode }>) {
  if (isLoading) return <Skeleton h="1.55em" w="6ch" />;
  return children ?? "—";
}

/**
 * When the yearly neural remap is ready. ESI leaves the cooldown date out for
 * a character that has never used one.
 */
function remapStatus(
  attributes: CharactersCharacterIdAttributesGet,
  now: number,
) {
  const cooldownEnd = attributes.accrued_remap_cooldown_date;
  return cooldownEnd === undefined || Date.parse(cooldownEnd) <= now
    ? "Available"
    : formatRelative(Date.parse(cooldownEnd), now);
}

function remapDetails(attributes: CharactersCharacterIdAttributesGet) {
  const details: string[] = [];
  if (attributes.last_remap_date) {
    details.push(`Last remapped on ${formatDate(attributes.last_remap_date)}`);
  }
  if (attributes.bonus_remaps) {
    details.push(
      `${attributes.bonus_remaps} bonus ${attributes.bonus_remaps === 1 ? "remap" : "remaps"} available`,
    );
  }
  return details.join(" · ");
}

export interface SkillsHeroProps {
  characterId: number;
  now: number;
  /** Undefined while loading, or when they could not be loaded. */
  totals?: {
    skillPoints: number;
    unallocated: number;
    trained: number;
    maxed: number;
  };
  totalsLoading: boolean;
  attributes?: CharactersCharacterIdAttributesGet;
  attributesLoading: boolean;
}

/** The character: skill points, how many skills they cover, and attributes. */
export function SkillsHero({
  characterId,
  now,
  totals,
  totalsLoading,
  attributes,
  attributesLoading,
}: Readonly<SkillsHeroProps>) {
  const details = attributes ? remapDetails(attributes) : "";
  return (
    <HeroCard
      artwork={<CharacterAvatar characterId={characterId} size={170} alt="" />}
    >
      <Title order={2} size="h3">
        <CharacterAnchor characterId={characterId} inherit>
          <EveEntityName
            span
            inherit
            entityId={characterId}
            category="character"
          />
        </CharacterAnchor>
      </Title>

      <Group gap="xl">
        <HeroStat
          label="Skill points"
          value={
            <Value isLoading={totalsLoading}>
              {totals && formatInteger(totals.skillPoints)}
            </Value>
          }
        />
        <HeroStat
          label="Unallocated"
          value={
            <Value isLoading={totalsLoading}>
              {totals && formatInteger(totals.unallocated)}
            </Value>
          }
        />
        <HeroStat
          label="Skills trained"
          value={
            <Value isLoading={totalsLoading}>
              {totals && formatInteger(totals.trained)}
            </Value>
          }
        />
        <HeroStat
          label="At level V"
          value={
            <Value isLoading={totalsLoading}>
              {totals && formatInteger(totals.maxed)}
            </Value>
          }
        />
      </Group>

      <Group gap="xl">
        {CHARACTER_ATTRIBUTES.map((attribute) => {
          const Icon = ATTRIBUTE_ICONS[attribute];
          return (
            <HeroStat
              key={attribute}
              label={CHARACTER_ATTRIBUTE_LABELS[attribute]}
              value={
                <Group gap={6} wrap="nowrap">
                  <Icon size={20} alt="" />
                  <Value isLoading={attributesLoading}>
                    {attributes?.[attribute]}
                  </Value>
                </Group>
              }
            />
          );
        })}
        <HeroStat
          label="Neural remap"
          value={
            <Value isLoading={attributesLoading}>
              {attributes && remapStatus(attributes, now)}
            </Value>
          }
        />
      </Group>
      {/* Always one line tall, so the date arriving does not move the page. */}
      <Text size="xs" c="dimmed" mih="1.55em">
        {details}
      </Text>
    </HeroCard>
  );
}
