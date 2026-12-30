"use client";

import { memo, useMemo } from "react";
import { Badge, Group, Stack, Text } from "@mantine/core";

import type { DataTableColumn } from "@jitaspace/datatable";
import {
  EveEntityAvatar,
  SolarSystemName,
  StationName,
  TypeAvatar,
} from "@jitaspace/eve-components";
import { useEsiNameLookup } from "@jitaspace/hooks";
import { TimeAgoText } from "@jitaspace/ui";

import type { FleetFit } from "./useFleetFits";
import type { FleetRow } from "~/lib/fleet/rows";
import type { FleetRoster } from "~/lib/fleet/share";
import {
  EveEntityAnchor,
  SolarSystemAnchor,
  TypeAnchor,
} from "~/components/Anchor";
import { SolarSystemSecurityStatusBadge } from "~/components/Badge";
import { DataTable } from "~/components/DataTable";
import { FLEET_ROLE_LABELS, positionName } from "~/lib/fleet/rows";
import classes from "./Fleet.module.css";

interface NamedRow extends FleetRow {
  name: string | null;
  shipType: string | null;
  system: string | null;
  position: string;
  flyableFits?: number;
}

const ROLE_ORDER = [
  "fleet_commander",
  "wing_commander",
  "squad_commander",
  "squad_member",
] as const;

/** Commanders first, then by wing and squad, as the fleet window lists them. */
const positionOrder = (row: NamedRow) =>
  row.role === undefined
    ? null
    : `${ROLE_ORDER.indexOf(row.role)} ${row.position}`;

const pilotCell = (row: NamedRow) => (
  <Group gap="xs" wrap="nowrap">
    <EveEntityAvatar
      entityId={row.characterId}
      category="character"
      size="sm"
      alt=""
    />
    <EveEntityAnchor size="sm" entityId={row.characterId} category="character">
      {row.name ?? `Character ${row.characterId}`}
    </EveEntityAnchor>
  </Group>
);

const positionCell = (row: NamedRow) =>
  row.role && (
    <Stack gap={0}>
      <Text size="sm">{FLEET_ROLE_LABELS[row.role]}</Text>
      <Text size="xs" className={classes.secondary}>
        {row.position}
      </Text>
    </Stack>
  );

const shipCell = (row: NamedRow) =>
  row.shipTypeId !== undefined && (
    <Group gap="xs" wrap="nowrap">
      <TypeAvatar typeId={row.shipTypeId} size="sm" alt="" />
      <Stack gap={0}>
        <TypeAnchor typeId={row.shipTypeId} size="sm">
          {row.shipType ?? `Type ${row.shipTypeId}`}
        </TypeAnchor>
        {row.shipName && (
          <Text size="xs" className={classes.secondary}>
            {row.shipName}
          </Text>
        )}
      </Stack>
    </Group>
  );

const systemCell = (row: NamedRow) =>
  row.solarSystemId !== undefined && (
    <Stack gap={0}>
      <Group gap="xs" wrap="nowrap">
        <SolarSystemSecurityStatusBadge
          solarSystemId={row.solarSystemId}
          size="sm"
          className={classes.whole}
        />
        <SolarSystemAnchor solarSystemId={row.solarSystemId} size="sm">
          <SolarSystemName span inherit solarSystemId={row.solarSystemId} />
        </SolarSystemAnchor>
      </Group>
      {row.stationId !== undefined && (
        <Text size="xs" className={classes.secondary}>
          <StationName span inherit stationId={row.stationId} />
        </Text>
      )}
      {row.structureId !== undefined && (
        <Text size="xs" className={classes.secondary}>
          In a structure
        </Text>
      )}
    </Stack>
  );

/** Said in words, not by colour alone. */
function statusBadge(
  value: boolean | undefined,
  yes: string,
  no: string,
  noColor: string,
) {
  if (value === undefined) return null;
  return (
    <Badge
      variant="light"
      color={value ? "green" : noColor}
      className={classes.whole}
    >
      {value ? yes : no}
    </Badge>
  );
}

/** `undefined` until the pilot says either way. */
const isReady = (row: NamedRow) =>
  row.pilot?.status === undefined ? undefined : row.pilot.status === "ready";

export interface FleetMembersTableProps {
  rows: FleetRow[];
  wings?: FleetRoster["wings"];
  fits: FleetFit[];
  /** Whether ESI told us about the members, which it does only to the boss. */
  hasEsiMembers: boolean;
  isLoading?: boolean;
}

/** Everyone we know to be in the fleet, with what they fly and where. */
export const FleetMembersTable = memo(
  ({ rows, wings, fits, hasEsiMembers, isLoading }: FleetMembersTableProps) => {
    const entries = useMemo(
      () =>
        rows.flatMap((row) => [
          { id: row.characterId, category: "character" as const },
          ...(row.shipTypeId === undefined
            ? []
            : [{ id: row.shipTypeId, category: "inventory_type" as const }]),
          ...(row.solarSystemId === undefined
            ? []
            : [{ id: row.solarSystemId, category: "solar_system" as const }]),
        ]),
      [rows],
    );
    const names = useEsiNameLookup(entries);

    const data = useMemo<NamedRow[]>(() => {
      const nameOf = (id?: number) =>
        id === undefined ? null : (names[id.toString()]?.value?.name ?? null);
      return rows.map((row) => {
        const checks = row.pilot?.fitChecks;
        return {
          ...row,
          name: nameOf(row.characterId),
          shipType: nameOf(row.shipTypeId),
          system: nameOf(row.solarSystemId),
          position: positionName(row, wings),
          flyableFits:
            checks && Object.keys(checks).length > 0
              ? fits.filter(({ key }) => checks[key]?.canFly).length
              : undefined,
        };
      });
    }, [rows, names, wings, fits]);

    const hasFits = fits.length > 0;
    const fitCount = fits.length;
    const columns = useMemo<DataTableColumn<NamedRow>[]>(
      () => [
        {
          id: "pilot",
          header: "Pilot",
          accessor: "name",
          sortable: true,
          enableHiding: false,
          cell: pilotCell,
        },
        {
          id: "position",
          header: "Position",
          accessor: "position",
          sortable: true,
          sortAccessor: positionOrder,
          cell: positionCell,
        },
        {
          id: "ship",
          header: "Ship",
          accessor: "shipType",
          sortable: true,
          cell: shipCell,
        },
        {
          id: "system",
          header: "System",
          accessor: "system",
          sortable: true,
          cell: systemCell,
        },
        {
          id: "online",
          header: "Online",
          sortable: true,
          sortAccessor: (row) =>
            row.pilot?.online === undefined ? null : Number(!row.pilot.online),
          cell: (row) =>
            statusBadge(row.pilot?.online, "Online", "Offline", "gray"),
        },
        {
          id: "status",
          header: "Status",
          sortable: true,
          sortAccessor: (row) => row.pilot?.status,
          cell: (row) =>
            statusBadge(isReady(row), "Ready", "Not ready", "orange"),
        },
        ...(hasFits
          ? [
              {
                id: "fits",
                header: "Can fly",
                sortable: true,
                sortAccessor: (row) => row.flyableFits,
                cell: (row) =>
                  row.flyableFits !== undefined && (
                    <Text size="sm" className={classes.nowrap}>
                      {row.flyableFits} of {fitCount}{" "}
                      {fitCount === 1 ? "fit" : "fits"}
                    </Text>
                  ),
              } satisfies DataTableColumn<NamedRow>,
            ]
          : []),
        ...(hasEsiMembers
          ? [
              {
                id: "fleetWarp",
                header: "Fleet warp",
                sortable: true,
                sortAccessor: (row) =>
                  row.takesFleetWarp === undefined
                    ? null
                    : Number(!row.takesFleetWarp),
                cell: (row) =>
                  row.takesFleetWarp !== undefined &&
                  (row.takesFleetWarp ? "Takes it" : "Exempt"),
              } satisfies DataTableColumn<NamedRow>,
              {
                id: "joined",
                header: "Joined",
                sortable: true,
                sortAccessor: (row) =>
                  row.joinTime ? Date.parse(row.joinTime) : null,
                cell: (row) =>
                  row.joinTime && (
                    <TimeAgoText
                      span
                      size="sm"
                      date={new Date(row.joinTime)}
                      addSuffix
                      updateInterval={30_000}
                    />
                  ),
              } satisfies DataTableColumn<NamedRow>,
            ]
          : []),
      ],
      [hasFits, fitCount, hasEsiMembers],
    );

    return (
      <DataTable
        data={data}
        columns={columns}
        rowId={(row) => row.characterId}
        isLoading={isLoading}
        emptyText="No pilots to show yet."
        withGlobalFilter
        withColumnVisibility
        withPagination
        defaultPageSize={25}
        initialSort={{ columnId: "position", direction: "asc" }}
        verticalSpacing="xs"
        highlightOnHover
        striped
      />
    );
  },
);
FleetMembersTable.displayName = "FleetMembersTable";
