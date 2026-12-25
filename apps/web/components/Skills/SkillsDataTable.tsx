"use client";

import { memo, useMemo } from "react";
import { Badge, Box, Group, Text } from "@mantine/core";

import type { DataTableColumn } from "@jitaspace/datatable";
import { SkillBar } from "@jitaspace/ui";
import { skillLevelRomanNumeral } from "@jitaspace/utils";

import type { SkillRow } from "./skills";
import type { CharacterAttribute } from "~/lib/skillTraining";
import { GroupAnchor, TypeAnchor } from "~/components/Anchor";
import { DataTable } from "~/components/DataTable";
import { formatInteger } from "~/lib/format";
import { CHARACTER_ATTRIBUTE_LABELS } from "~/lib/skillTraining";
import classes from "./skillTables.module.css";

const attributeLabel = (attribute: CharacterAttribute | null) =>
  attribute === null ? undefined : CHARACTER_ATTRIBUTE_LABELS[attribute];

function levelText(row: SkillRow) {
  if (row.level > 0) return skillLevelRomanNumeral(row.level);
  return row.isInjected ? "Injected" : "—";
}

function LevelCell({ row }: Readonly<{ row: SkillRow }>) {
  return (
    <Group gap="xs" wrap="nowrap" miw="max-content">
      <SkillBar
        activeLevel={row.level}
        requiredLevel={row.queuedLevel ?? 0}
        requirementType="queued"
      />
      <Text size="sm">{levelText(row)}</Text>
      {row.isTraining && (
        <Badge size="xs" className={classes.badge} variant="light" color="teal">
          Training
        </Badge>
      )}
      {!row.isTraining && row.queuedLevel !== undefined && (
        <Badge size="xs" className={classes.badge} variant="light">
          {skillLevelRomanNumeral(row.queuedLevel)} queued
        </Badge>
      )}
      {row.activeLevel < row.level && (
        <Badge
          size="xs"
          className={classes.badge}
          variant="light"
          color="orange"
        >
          {row.activeLevel === 0
            ? "Inactive"
            : `${skillLevelRomanNumeral(row.activeLevel)} active`}
        </Badge>
      )}
    </Group>
  );
}

const COLUMNS: DataTableColumn<SkillRow>[] = [
  {
    id: "name",
    header: "Skill",
    accessor: "name",
    sortable: true,
    enableHiding: false,
    cell: (row) => (
      <Box miw={140}>
        <TypeAnchor typeId={row.typeId} size="sm">
          {row.name}
        </TypeAnchor>
      </Box>
    ),
  },
  {
    id: "level",
    header: "Level",
    accessor: "level",
    sortable: true,
    filter: { type: "range", min: 0, max: 5, step: 1 },
    cell: (row) => <LevelCell row={row} />,
  },
  {
    id: "skillPoints",
    header: "Skill points",
    accessor: "skillPoints",
    sortable: true,
    align: "right",
    cell: (row) => (
      <Text size="sm" className={classes.nowrap}>
        {formatInteger(row.skillPoints)}
        {row.maxSkillPoints !== null && (
          <Text span inherit c="dimmed" className={classes.nowrap}>
            {" "}
            / {formatInteger(row.maxSkillPoints)}
          </Text>
        )}
      </Text>
    ),
  },
  {
    id: "group",
    header: "Group",
    accessor: "groupName",
    sortable: true,
    cell: (row) => (
      <GroupAnchor groupId={row.groupId} size="sm">
        {row.groupName}
      </GroupAnchor>
    ),
  },
  {
    id: "rank",
    header: "Rank",
    accessor: "rank",
    sortable: true,
    align: "right",
    filter: { type: "range", min: 1 },
    cell: (row) => (row.rank === null ? "—" : `${row.rank}×`),
  },
  {
    id: "primary",
    header: "Primary",
    accessor: (row) => attributeLabel(row.primaryAttribute),
    sortable: true,
    filter: { type: "multi-select" },
  },
  {
    id: "secondary",
    header: "Secondary",
    accessor: (row) => attributeLabel(row.secondaryAttribute),
    sortable: true,
    filter: { type: "multi-select" },
  },
];

const COLUMNS_IN_GROUP = COLUMNS.filter((column) => column.id !== "group");

export interface SkillsDataTableProps {
  rows: SkillRow[];
  /** Left out when every row is of the one group picked. */
  showGroup: boolean;
  isLoading?: boolean;
  emptyText?: string;
}

export const SkillsDataTable = memo(
  ({ rows, showGroup, isLoading, emptyText }: SkillsDataTableProps) => {
    const columns = useMemo(
      () => (showGroup ? COLUMNS : COLUMNS_IN_GROUP),
      [showGroup],
    );
    return (
      <DataTable
        data={rows}
        columns={columns}
        rowId={(row) => row.typeId}
        isLoading={isLoading}
        emptyText={emptyText}
        withGlobalFilter
        withColumnVisibility
        withPagination
        defaultPageSize={25}
        initialSort={{ columnId: "skillPoints", direction: "desc" }}
        verticalSpacing="xs"
        highlightOnHover
        striped
      />
    );
  },
);
SkillsDataTable.displayName = "SkillsDataTable";
