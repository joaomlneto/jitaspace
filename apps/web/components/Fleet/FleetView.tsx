"use client";

import { useMemo } from "react";
import { Alert, SimpleGrid, Stack, Title } from "@mantine/core";

import type { CharacterFleetMembership } from "@jitaspace/hooks";
import { useFleet } from "@jitaspace/hooks";

import type { FleetShareEntry } from "~/lib/fleet/share";
import { WaitlistPanel } from "~/components/FleetWaitlist/WaitlistPanel";
import { toFleetRows, toRoster } from "~/lib/fleet/rows";
import { FleetCharacterSync } from "./FleetCharacterSync";
import { FleetComposition } from "./FleetComposition";
import { FleetFitsPanel } from "./FleetFitsPanel";
import { FleetMembersTable } from "./FleetMembersTable";
import { FleetSharingPanel } from "./FleetSharingPanel";
import { useFleetSession } from "./fleetStore";
import { FleetSummary } from "./FleetSummary";
import { useFleetFits } from "./useFleetFits";

export interface FleetViewProps {
  fleetId: number;
  /** The user's own characters in this fleet; at least one. */
  memberships: CharacterFleetMembership[];
}

/** One fleet, as far as ESI and its own pilots tell. */
export function FleetView({ fleetId, memberships }: Readonly<FleetViewProps>) {
  const bossId = memberships[0]?.fleet.fleet_boss_id ?? 0;
  const isBoss = memberships.some(({ characterId }) => characterId === bossId);
  const { settings, members, wings, isLoading, error } = useFleet(
    isBoss ? fleetId : undefined,
    isBoss ? bossId : undefined,
  );
  const leaderId = isBoss
    ? bossId
    : memberships.find(({ fleet }) => fleet.role === "fleet_commander")
        ?.characterId;
  const exchanges = useFleetSession((state) => state.exchanges);
  const fits = useFleetFits(fleetId);

  const ownRoster = useMemo(
    () =>
      members && wings
        ? toRoster(members, wings, settings?.motd ?? "")
        : undefined,
    [members, wings, settings?.motd],
  );

  const characterIds = useMemo(
    () => memberships.map(({ characterId }) => characterId),
    [memberships],
  );
  const { rows, roster } = useMemo(() => {
    // Each own character hears what it may: one that leads the fleet hears
    // more than one that does not, so the fuller share wins.
    const heard = new Map<number, FleetShareEntry>();
    for (const characterId of characterIds) {
      for (const entry of exchanges[characterId]?.entries ?? []) {
        if (entry.share.pilot || !heard.has(entry.characterId)) {
          heard.set(entry.characterId, entry);
        }
      }
    }
    const entries = [...heard.values()].filter(
      (entry) => !characterIds.includes(entry.characterId),
    );
    const known =
      ownRoster ??
      entries.find((entry) => entry.characterId === bossId)?.share.roster;
    return {
      roster: known,
      rows: toFleetRows({
        members,
        roster: known,
        entries,
        own: memberships.map(({ characterId, fleet }) => ({
          characterId,
          role: fleet.role,
          wingId: fleet.wing_id,
          squadId: fleet.squad_id,
          pilot: exchanges[characterId]?.pilot,
        })),
      }),
    };
  }, [memberships, characterIds, exchanges, members, ownRoster, bossId]);

  return (
    <Stack>
      {memberships.map(({ characterId }) => (
        <FleetCharacterSync
          key={characterId}
          characterId={characterId}
          fleetId={fleetId}
          roster={characterId === bossId ? ownRoster : undefined}
        />
      ))}

      <FleetSummary
        bossId={bossId}
        memberships={memberships}
        settings={settings}
        roster={roster}
        memberCount={rows.length}
        isComplete={roster !== undefined}
      />

      {!isBoss && (
        <Alert color="blue" title="You see what the fleet shares with you">
          EVE gives the list of pilots, their ships and their systems to the
          fleet boss only. Everything else here comes from pilots who have this
          page open and chose to share it
          {roster
            ? "."
            : ". When the boss opens this page and shares the fleet structure, everyone will be listed."}
        </Alert>
      )}
      {isBoss && error && !members && (
        <Alert color="orange" title="The fleet could not be read">
          EVE did not answer with this fleet&apos;s pilots. Trying again every
          few seconds.
        </Alert>
      )}

      <FleetComposition rows={rows} />
      {leaderId !== undefined && (
        <WaitlistPanel
          fleetId={fleetId}
          leaderId={leaderId}
          isBoss={isBoss}
          inFleet={members?.map((member) => member.character_id)}
        />
      )}
      <Title order={2} size="h4">
        Pilots
      </Title>
      <FleetMembersTable
        rows={rows}
        wings={roster?.wings}
        fits={fits}
        hasEsiMembers={members !== undefined}
        isLoading={isBoss && isLoading && !members}
      />
      <SimpleGrid cols={{ base: 1, md: 2 }}>
        <FleetSharingPanel
          fleetId={fleetId}
          characterIds={characterIds}
          isBoss={isBoss}
        />
        <FleetFitsPanel
          fleetId={fleetId}
          characterIds={characterIds}
          fits={fits}
          rows={rows}
        />
      </SimpleGrid>
    </Stack>
  );
}
