"use client";

import {
  Group,
  Progress,
  Select,
  SimpleGrid,
  Text,
  UnstyledButton,
} from "@mantine/core";

import type { SkillGroupSummary } from "./skills";
import { formatCountOf, formatInteger } from "~/lib/format";
import classes from "./SkillGroupPicker.module.css";

export interface SkillGroupPickerProps {
  groups: readonly SkillGroupSummary[];
  /** Whether how much is trained is known; if not, only the sizes show. */
  showProgress: boolean;
  /** The group shown, or null for all of them. */
  value: number | null;
  onChange: (groupId: number | null) => void;
}

/**
 * The skill groups as the game's skill window lays them out, each with how
 * much of it is trained. Picking one shows only its skills; picking it again
 * shows them all. On a phone the tiles would fill the screen before the first
 * skill, so there it is a dropdown.
 */
export function SkillGroupPicker({
  groups,
  showProgress,
  value,
  onChange,
}: Readonly<SkillGroupPickerProps>) {
  return (
    <>
      <Select
        hiddenFrom="sm"
        label="Skill group"
        placeholder="All groups"
        clearable
        searchable
        data={groups.map((group) => ({
          value: String(group.groupId),
          label: showProgress
            ? `${group.name} (${group.trained} / ${group.skills})`
            : group.name,
        }))}
        value={value === null ? null : String(value)}
        onChange={(next) => {
          onChange(next === null ? null : Number(next));
        }}
      />
      <SimpleGrid
        visibleFrom="sm"
        cols={{ base: 3, md: 4, lg: 5 }}
        spacing="xs"
        verticalSpacing="xs"
        role="group"
        aria-label="Skill groups"
      >
        {groups.map((group) => {
          const percent =
            group.maxSkillPoints === 0
              ? 0
              : (group.skillPoints / group.maxSkillPoints) * 100;
          return (
            <UnstyledButton
              key={group.groupId}
              className={classes.tile}
              aria-pressed={group.groupId === value}
              onClick={() => {
                onChange(group.groupId === value ? null : group.groupId);
              }}
            >
              <Text
                component="span"
                display="block"
                size="sm"
                fw={600}
                truncate
              >
                {group.name}
              </Text>
              <Group component="span" justify="space-between" gap={4}>
                <Text component="span" size="xs" c="dimmed">
                  {showProgress && `${group.trained} / `}
                  {formatCountOf(group.skills, "skill", "skills")}
                </Text>
                {showProgress && (
                  <Text component="span" size="xs" c="dimmed">
                    {formatInteger(group.skillPoints)} SP
                  </Text>
                )}
              </Group>
              {/* The figures above say the same, so the bar is decorative. */}
              <Progress
                value={percent}
                size="xs"
                mt={6}
                color={group.isTraining ? "teal" : undefined}
                aria-hidden
              />
            </UnstyledButton>
          );
        })}
      </SimpleGrid>
    </>
  );
}
