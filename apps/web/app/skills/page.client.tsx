"use client";

import { useCallback, useMemo } from "react";
import {
  Alert,
  Chip,
  Container,
  Group,
  Stack,
  Tabs,
  Text,
  Title,
} from "@mantine/core";
import { parseAsInteger, parseAsStringLiteral, useQueryState } from "nuqs";

import { SkillsIcon, TrainingQueueIcon } from "@jitaspace/eve-icons";
import {
  useCharacterAttributes,
  useCharacterSkillQueue,
  useCharacterSkills,
  useSelectedCharacter,
} from "@jitaspace/hooks";

import type { SkillCatalogEntry, SkillRow } from "~/components/Skills";
import { PageSkeleton } from "~/components/PageSkeleton";
import { ScopeGuard, scopeGuardFeature } from "~/components/ScopeGuard";
import {
  matchesSkillFilter,
  SKILL_FILTER_LABELS,
  SKILL_FILTERS,
  SkillGroupPicker,
  SkillQueue,
  SkillsDataTable,
  SkillsHero,
  toSkillGroups,
  toSkillRows,
  totalSkillPoints,
  toTrainingQueue,
  TrainingCard,
  TrainingCardSkeleton,
} from "~/components/Skills";
import { characterApps } from "~/config/apps";
import { useNow } from "~/lib/useNow";

const TABS = ["skills", "queue"] as const;
type SkillsTab = (typeof TABS)[number];

const NO_ROWS: SkillRow[] = [];

export interface SkillsPageProps {
  catalog: SkillCatalogEntry[];
}

function CharacterSkills({
  characterId,
  catalog,
  now,
}: Readonly<SkillsPageProps & { characterId: number; now: number }>) {
  const skills = useCharacterSkills(characterId);
  const skillQueue = useCharacterSkillQueue(characterId);
  const attributes = useCharacterAttributes(characterId);

  const [tab, setTab] = useQueryState(
    "tab",
    parseAsStringLiteral(TABS).withDefault("skills"),
  );
  const [filter, setFilter] = useQueryState(
    "show",
    parseAsStringLiteral(SKILL_FILTERS).withDefault("all"),
  );
  const [groupParam, setGroup] = useQueryState("group", parseAsInteger);

  const names = useMemo(
    () => new Map(catalog.map((skill) => [skill.typeId, skill.name])),
    [catalog],
  );
  const skillName = useCallback(
    (typeId: number) => names.get(typeId) ?? `Skill ${typeId}`,
    [names],
  );

  const sheet = skills.data?.data;
  const queueData = skillQueue.data?.data;
  const queue = useMemo(
    () => toTrainingQueue(queueData ?? [], now),
    [queueData, now],
  );
  const allRows = useMemo(
    () => toSkillRows(catalog, sheet?.skills ?? [], queue),
    [catalog, sheet, queue],
  );
  const groups = useMemo(() => toSkillGroups(allRows), [allRows]);
  // A group in the URL that has no skills to show (a hand-edited link) is
  // ignored rather than leaving an empty table with nothing selected above it.
  const group = groups.find(({ groupId }) => groupId === groupParam);
  const rows = useMemo(
    () =>
      allRows.filter(
        (row) =>
          (group === undefined || row.groupId === group.groupId) &&
          matchesSkillFilter(row, filter),
      ),
    [allRows, group, filter],
  );
  const totals = useMemo(
    () =>
      sheet && {
        skillPoints: totalSkillPoints(sheet.total_sp, sheet.skills, allRows),
        unallocated: sheet.unallocated_sp ?? 0,
        trained: allRows.filter((row) => row.level > 0).length,
        maxed: allRows.filter((row) => row.level === 5).length,
      },
    [sheet, allRows],
  );

  const failures = [
    { what: "Skills", query: skills },
    { what: "Training queue", query: skillQueue },
    { what: "Attributes", query: attributes },
  ].flatMap(({ what, query }) =>
    query.error && !query.data ? [{ what, message: query.error.message }] : [],
  );
  const queueUnavailable = skillQueue.isError && !queueData;
  const skillsUnavailable = skills.isError && !sheet;

  return (
    <>
      <SkillsHero
        characterId={characterId}
        now={now}
        totals={totals}
        totalsLoading={skills.isPending}
        attributes={attributes.data?.data}
        attributesLoading={attributes.isPending}
      />

      {failures.length > 0 && (
        <Alert color="orange" title="Some of this page could not be loaded">
          <Stack gap={2}>
            {failures.map(({ what, message }) => (
              <Text key={what} size="sm">
                {what}: {message}
              </Text>
            ))}
          </Stack>
        </Alert>
      )}

      {skillQueue.isPending ? (
        <TrainingCardSkeleton />
      ) : (
        <TrainingCard
          queue={queue}
          skillName={skillName}
          now={now}
          isUnavailable={queueUnavailable}
        />
      )}

      <Tabs
        value={tab}
        onChange={(value) => {
          void setTab(value as SkillsTab | null);
        }}
        variant="outline"
        keepMounted={false}
      >
        <Tabs.List>
          <Tabs.Tab
            value="skills"
            leftSection={<SkillsIcon size={16} alt="" />}
          >
            Skills
          </Tabs.Tab>
          <Tabs.Tab
            value="queue"
            leftSection={<TrainingQueueIcon size={16} alt="" />}
          >
            Training queue
            {queue.entries.length > 0 && ` (${queue.entries.length})`}
          </Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="skills" pt="md">
          <Stack>
            <SkillGroupPicker
              groups={groups}
              // Until the skills are in, a tile would claim none are trained.
              showProgress={sheet !== undefined}
              value={group?.groupId ?? null}
              onChange={(groupId) => {
                void setGroup(groupId);
              }}
            />
            <Chip.Group
              value={filter}
              onChange={(value) => {
                const next = SKILL_FILTERS.find((id) => id === value);
                if (next) void setFilter(next);
              }}
            >
              <Group gap="xs" role="radiogroup" aria-label="Skills shown">
                {SKILL_FILTERS.map((id) => (
                  <Chip key={id} value={id} size="xs" variant="outline">
                    {SKILL_FILTER_LABELS[id]}
                  </Chip>
                ))}
              </Group>
            </Chip.Group>
            <SkillsDataTable
              rows={skillsUnavailable ? NO_ROWS : rows}
              showGroup={group === undefined}
              isLoading={skills.isPending}
              emptyText={
                skillsUnavailable
                  ? "The skills could not be loaded."
                  : "No skills match."
              }
            />
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="queue" pt="md">
          <SkillQueue
            queue={queue}
            skillName={skillName}
            isLoading={skillQueue.isPending}
            isUnavailable={queueUnavailable}
          />
        </Tabs.Panel>
      </Tabs>
    </>
  );
}

export default function SkillsPage({ catalog }: Readonly<SkillsPageProps>) {
  const character = useSelectedCharacter();
  const now = useNow();
  return (
    <ScopeGuard
      feature={scopeGuardFeature(characterApps.skills)}
      requiredScopes={[
        "esi-skills.read_skills.v1",
        "esi-skills.read_skillqueue.v1",
      ]}
      loadingScopesComponent={<PageSkeleton />}
    >
      <Container size="xl">
        <Stack>
          <Group wrap="nowrap">
            <SkillsIcon width={48} alt="" />
            <Title order={1}>Skills</Title>
          </Group>
          {character && now !== null && (
            <CharacterSkills
              // A fresh start per character, so one's table search and page do
              // not carry over to the next.
              key={character.characterId}
              characterId={character.characterId}
              catalog={catalog}
              now={now}
            />
          )}
        </Stack>
      </Container>
    </ScopeGuard>
  );
}
