"use client";

import { useMemo } from "react";
import { Group, Stack, Text } from "@mantine/core";

import type { DataTableColumn } from "@jitaspace/datatable";
import { EveEntityAvatar, EveEntityName } from "@jitaspace/eve-components";
import { useEsiNameLookup } from "@jitaspace/hooks";

import type { LeaderWaitlistEntry } from "~/lib/fleet/waitlist";
import { EveEntityAnchor } from "~/components/Anchor";
import { DataTable } from "~/components/DataTable";
import classes from "~/components/Fleet/Fleet.module.css";
import { WAITLIST_STATUSES } from "~/lib/fleet/waitlist";
import { LastSeen } from "./LastSeen";
import { RowActions } from "./RowActions";
import { WaitlistShip } from "./WaitlistShip";
import { WaitlistStatusBadge } from "./WaitlistStatusBadge";
import { WaitTime } from "./WaitTime";

interface Row extends LeaderWaitlistEntry {
  name: string | null;
  shipType: string | null;
}

export interface WaitlistActions {
  isBusy: boolean;
  approve: (entry: LeaderWaitlistEntry) => void;
  reject: (entry: LeaderWaitlistEntry, reason: string) => void;
  remove: (entry: LeaderWaitlistEntry) => void;
  /** Absent for a leader whom ESI does not let invite. */
  invite?: (entry: LeaderWaitlistEntry) => void;
}

const pilotCell = (row: Row) => (
  <Group gap="xs" wrap="nowrap">
    <EveEntityAvatar
      entityId={row.characterId}
      category="character"
      size="sm"
      alt=""
    />
    <Stack gap={0}>
      <EveEntityAnchor
        size="sm"
        entityId={row.characterId}
        category="character"
      >
        <EveEntityName
          span
          inherit
          entityId={row.characterId}
          category="character"
        />
      </EveEntityAnchor>
      <LastSeen at={row.seenAt} />
    </Stack>
  </Group>
);

const skillsCell = ({ skills }: Row) => {
  if (!skills) return null;
  const noun = skills.missingSkills === 1 ? "skill" : "skills";
  return (
    <Text size="sm" className={classes.nowrap}>
      {skills.canFly ? "Can fly it" : `Missing ${skills.missingSkills} ${noun}`}
    </Text>
  );
};

/** Who is waiting, longest first, and what to do about each. */
export function WaitlistTable({
  entries,
  actions,
}: Readonly<{ entries: LeaderWaitlistEntry[]; actions: WaitlistActions }>) {
  const nameEntries = useMemo(
    () =>
      entries.flatMap(({ characterId, fit }) => [
        { id: characterId, category: "character" as const },
        { id: fit.shipTypeId, category: "inventory_type" as const },
      ]),
    [entries],
  );
  const names = useEsiNameLookup(nameEntries);
  const data = useMemo<Row[]>(() => {
    const nameOf = (id: number) => names[id.toString()]?.value?.name ?? null;
    return entries.map((entry) => ({
      ...entry,
      name: nameOf(entry.characterId),
      shipType: nameOf(entry.fit.shipTypeId),
    }));
  }, [entries, names]);

  const columns: DataTableColumn<Row>[] = [
    {
      id: "pilot",
      header: "Pilot",
      accessor: "name",
      sortable: true,
      enableHiding: false,
      cell: pilotCell,
    },
    {
      id: "waiting",
      header: "Waiting",
      sortable: true,
      // Ascending is the longest wait first.
      sortAccessor: (row) => row.joinedAt,
      cell: (row) => <WaitTime since={row.joinedAt} />,
    },
    {
      id: "ship",
      header: "Ship",
      accessor: "shipType",
      sortable: true,
      cell: ({ fit, shipType }) => (
        <WaitlistShip fit={fit} shipType={shipType} />
      ),
    },
    {
      id: "skills",
      header: "Skills",
      sortable: true,
      sortAccessor: (row) => row.skills?.missingSkills,
      cell: skillsCell,
    },
    {
      id: "note",
      header: "Note",
      accessor: "note",
    },
    {
      id: "status",
      header: "Status",
      sortable: true,
      sortAccessor: (row) => WAITLIST_STATUSES.indexOf(row.status),
      cell: (row) => (
        <Stack gap={2} align="flex-start">
          <WaitlistStatusBadge status={row.status} />
          {row.reason && (
            <Text size="xs" className={classes.secondary}>
              {row.reason}
            </Text>
          )}
        </Stack>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      enableHiding: false,
      cell: (row) => (
        <RowActions
          entry={row}
          name={row.name ?? "this pilot"}
          actions={actions}
        />
      ),
    },
  ];

  return (
    <DataTable
      data={data}
      columns={columns}
      rowId={(row) => row.characterId}
      emptyText="Nobody is waiting."
      withGlobalFilter
      withColumnVisibility
      withPagination
      defaultPageSize={25}
      initialSort={{ columnId: "waiting", direction: "asc" }}
      verticalSpacing="xs"
      highlightOnHover
      striped
    />
  );
}
