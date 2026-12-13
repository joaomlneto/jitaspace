"use client";

import { Container, Grid, Group, Stack, Title } from "@mantine/core";

import { SkillsIcon } from "@jitaspace/eve-icons";
import { useSelectedCharacter } from "@jitaspace/hooks";

import { ScopeGuard, scopeGuardFeature } from "~/components/ScopeGuard";
import {
  CharacterAttributesRingProgress,
  SkillQueueTimeline,
  SkillTreeNav,
} from "~/components/Skills";
import { characterApps } from "~/config/apps";

export interface SkillsPageProps {
  groups: {
    groupId: number;
    name: string;
    published: boolean;
    types: {
      typeId: number;
      name: string;
      description: string;
      iconId: number | null;
      graphicId: number | null;
      published: boolean;
      attributes: {
        attributeId: number;
        value: number;
      }[];
    }[];
  }[];
}

export default function SkillsPage({ groups }: Readonly<SkillsPageProps>) {
  const character = useSelectedCharacter();
  return (
    <ScopeGuard
      feature={scopeGuardFeature(characterApps.skills)}
      requiredScopes={[
        "esi-skills.read_skills.v1",
        "esi-skills.read_skillqueue.v1",
      ]}
    >
      <Container size="xl">
        <Stack gap="xl">
          <Group>
            <SkillsIcon width={48} />
            <Title>Skills</Title>
          </Group>
          {character && (
            <CharacterAttributesRingProgress
              characterId={character.characterId}
            />
          )}
          <Grid>
            <Grid.Col span="content">
              {character && (
                <SkillQueueTimeline characterId={character.characterId} />
              )}
            </Grid.Col>
            <Grid.Col span="auto" miw={690}>
              {character && (
                <SkillTreeNav
                  characterId={character.characterId}
                  groups={groups}
                />
              )}
            </Grid.Col>
          </Grid>
        </Stack>
      </Container>
    </ScopeGuard>
  );
}
