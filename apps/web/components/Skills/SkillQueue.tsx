"use client";

import { useMemo } from "react";
import { Box, Progress, Skeleton, Stack, Text, Tooltip } from "@mantine/core";

import type { DataTableColumn } from "@jitaspace/datatable";
import { skillLevelRomanNumeral } from "@jitaspace/utils";

import type { QueueEntry, TrainingQueue } from "./skills";
import { TypeAnchor } from "~/components/Anchor";
import { DataTable } from "~/components/DataTable";
import {
  formatCountOf,
  formatDateTime,
  formatDuration,
  formatInteger,
  formatPercent,
} from "~/lib/format";
import classes from "./skillTables.module.css";

const QUEUE_BAR_HEIGHT = 20;

interface QueueRow extends QueueEntry {
  /**
   * Its place among what is left to train, from 1. ESI's own positions still
   * count the entries that have finished.
   */
  place: number;
  name: string;
}

const dateCell = (time: number | undefined) =>
  time === undefined ? (
    "—"
  ) : (
    <span className={classes.nowrap}>
      {formatDateTime(new Date(time).toISOString())}
    </span>
  );

const COLUMNS: DataTableColumn<QueueRow>[] = [
  {
    id: "position",
    header: "#",
    accessor: "place",
    sortable: true,
    align: "right",
    width: 60,
  },
  {
    id: "skill",
    header: "Skill",
    accessor: "name",
    sortable: true,
    enableHiding: false,
    cell: (row) => (
      <Box miw={140}>
        <TypeAnchor typeId={row.typeId} size="sm">
          {row.name} {skillLevelRomanNumeral(row.level)}
        </TypeAnchor>
      </Box>
    ),
  },
  {
    id: "progress",
    header: "Trained",
    accessor: "progress",
    sortable: true,
    align: "right",
    cell: (row) => formatPercent(row.progress),
  },
  {
    id: "remainingSp",
    header: "SP to train",
    accessor: "remainingSp",
    sortable: true,
    align: "right",
    cell: (row) => formatInteger(row.remainingSp),
  },
  {
    id: "time",
    header: "Time left",
    accessor: "remainingMs",
    sortable: true,
    align: "right",
    cell: (row) =>
      row.remainingMs === undefined ? (
        "—"
      ) : (
        <span className={classes.nowrap}>
          {formatDuration(row.remainingMs)}
        </span>
      ),
  },
  {
    id: "start",
    header: "Starts (EVE time)",
    accessor: "start",
    sortable: true,
    cell: (row) => (row.isTraining ? "Training now" : dateCell(row.start)),
  },
  {
    id: "finish",
    header: "Finishes (EVE time)",
    accessor: "finish",
    sortable: true,
    cell: (row) => dateCell(row.finish),
  },
];

/**
 * How the queue's time divides between its entries, like the bar in the
 * game's training queue. The table below carries the same figures.
 */
function QueueBar({ rows }: Readonly<{ rows: readonly QueueRow[] }>) {
  const total = rows.reduce((sum, row) => sum + (row.remainingMs ?? 0), 0);
  if (total === 0) return null;
  return (
    <Progress.Root size={QUEUE_BAR_HEIGHT} aria-hidden>
      {rows.map((row, index) => (
        <Tooltip
          key={row.key}
          label={`${row.name} ${skillLevelRomanNumeral(row.level)}: ${formatDuration(row.remainingMs ?? 0)}`}
        >
          {/* Two alternating shades, so neighbours can be told apart. */}
          <Progress.Section
            value={((row.remainingMs ?? 0) / total) * 100}
            color={index % 2 === 0 ? "teal.7" : "teal.4"}
            withAria={false}
          />
        </Tooltip>
      ))}
    </Progress.Root>
  );
}

export interface SkillQueueProps {
  queue: TrainingQueue;
  skillName: (typeId: number) => string;
  isLoading?: boolean;
  isUnavailable?: boolean;
}

export function SkillQueue({
  queue,
  skillName,
  isLoading = false,
  isUnavailable = false,
}: Readonly<SkillQueueProps>) {
  const rows = useMemo<QueueRow[]>(
    () =>
      queue.entries.map((entry, index) => ({
        ...entry,
        place: index + 1,
        name: skillName(entry.typeId),
      })),
    [queue.entries, skillName],
  );
  return (
    <Stack>
      {isLoading ? <Skeleton h={QUEUE_BAR_HEIGHT} /> : <QueueBar rows={rows} />}
      <DataTable
        data={rows}
        columns={COLUMNS}
        rowId={(row) => row.key}
        isLoading={isLoading}
        emptyText={
          isUnavailable
            ? "The training queue could not be loaded."
            : "The training queue is empty."
        }
        withGlobalFilter
        withColumnVisibility
        withPagination
        defaultPageSize={50}
        initialSort={{ columnId: "position", direction: "asc" }}
        verticalSpacing="xs"
        highlightOnHover
        striped
      />
      {queue.finished.length > 0 && (
        <Text size="sm" c="dimmed">
          {formatCountOf(queue.finished.length, "level has", "levels have")}{" "}
          finished since this character last logged in, and{" "}
          {queue.finished.length === 1 ? "is" : "are"} counted as trained here.
        </Text>
      )}
    </Stack>
  );
}
