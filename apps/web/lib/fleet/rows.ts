import type { FleetMember, FleetWing } from "@jitaspace/hooks";

import type { FleetRoster, FleetShareEntry, PilotInfo } from "./share";

export type FleetRole = FleetRoster["members"][number]["role"];

export const FLEET_ROLE_LABELS: Record<FleetRole, string> = {
  fleet_commander: "Fleet Commander",
  wing_commander: "Wing Commander",
  squad_commander: "Squad Commander",
  squad_member: "Squad Member",
};

/** One pilot of the fleet, from ESI where it tells us and shares where not. */
export interface FleetRow {
  characterId: number;
  role?: FleetRole;
  wingId?: number;
  squadId?: number;
  shipTypeId?: number;
  shipName?: string;
  solarSystemId?: number;
  stationId?: number;
  structureId?: number;
  takesFleetWarp?: boolean;
  joinTime?: string;
  /** What the pilot chose to share with us, if anything. */
  pilot?: PilotInfo;
}

/** The structure the boss's page passes on to the rest of the fleet. */
export function toRoster(
  members: readonly FleetMember[],
  wings: readonly FleetWing[],
  motd: string,
): FleetRoster {
  return {
    motd: motd.slice(0, 8000),
    wings: wings.map(({ id, name, squads }) => ({
      id,
      name,
      squads: squads.map((squad) => ({ id: squad.id, name: squad.name })),
    })),
    // Only who is where in the fleet. Ships and systems are the pilots' own to
    // share.
    members: members.map((member) => ({
      characterId: member.character_id,
      role: member.role,
      wingId: member.wing_id,
      squadId: member.squad_id,
    })),
  };
}

/** What is known of a pilot's ship and place: ESI first, then what they share. */
function withShare(row: FleetRow | undefined, pilot: PilotInfo) {
  const { ship, location } = pilot;
  // A pilot in a ship ESI lists differently has just changed ships, and their
  // name for it belongs to the other one.
  const sameShip =
    row?.shipTypeId === undefined || row.shipTypeId === ship?.typeId;
  const sameSystem =
    row?.solarSystemId === undefined ||
    row.solarSystemId === location?.solarSystemId;
  return {
    shipTypeId: row?.shipTypeId ?? ship?.typeId,
    shipName: sameShip ? ship?.name : undefined,
    solarSystemId: row?.solarSystemId ?? location?.solarSystemId,
    stationId: row?.stationId ?? (sameSystem ? location?.stationId : undefined),
    structureId: sameSystem ? location?.structureId : undefined,
    pilot,
  };
}

/**
 * Everyone known to be in the fleet. `members` is ESI's own list, which only
 * the boss can read; without it the list is the boss's shared roster, or
 * failing that whoever shares something, plus the user's own characters.
 */
export function toFleetRows({
  members,
  roster,
  entries,
  own,
}: {
  members?: readonly FleetMember[];
  roster?: FleetRoster;
  entries: readonly FleetShareEntry[];
  own: readonly {
    characterId: number;
    role: FleetRole;
    wingId: number;
    squadId: number;
    pilot?: PilotInfo;
  }[];
}): FleetRow[] {
  const rows = new Map<number, FleetRow>();
  const add = (row: FleetRow) => {
    rows.set(row.characterId, { ...rows.get(row.characterId), ...row });
  };

  if (members) {
    for (const member of members) {
      add({
        characterId: member.character_id,
        role: member.role,
        wingId: member.wing_id,
        squadId: member.squad_id,
        shipTypeId: member.ship_type_id,
        solarSystemId: member.solar_system_id,
        stationId: member.station_id,
        takesFleetWarp: member.takes_fleet_warp,
        joinTime: member.join_time,
      });
    }
  } else {
    for (const member of roster?.members ?? []) add(member);
    for (const { characterId, role, wingId, squadId } of own) {
      add({ characterId, role, wingId, squadId });
    }
  }

  const pilots = [
    ...entries.map(({ characterId, share }) => ({
      characterId,
      pilot: share.pilot,
    })),
    ...own,
  ];
  for (const { characterId, pilot } of pilots) {
    const row = rows.get(characterId);
    // ESI's list is complete, so a pilot missing from it has left the fleet
    // and only their share has yet to expire.
    if (!pilot || (members && !row)) continue;
    rows.set(characterId, { ...row, characterId, ...withShare(row, pilot) });
  }
  return [...rows.values()];
}

/** How many rows hold each value, most common first. */
export function countBy<T>(
  rows: readonly T[],
  valueOf: (row: T) => number | undefined,
): { id: number; count: number }[] {
  const counts = new Map<number, number>();
  for (const row of rows) {
    const id = valueOf(row);
    if (id !== undefined) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts]
    .map(([id, count]) => ({ id, count }))
    .sort((a, b) => b.count - a.count || a.id - b.id);
}

export interface ShipGroup {
  /** The hulls' inventory group ("Frigate"), once known. */
  groupId?: number;
  count: number;
  ships: { id: number; count: number }[];
}

/** Counted hulls by ship class, the most flown class first. */
export function groupShips(
  counts: readonly { id: number; count: number }[],
  groupOf: (typeId: number) => number | undefined,
): ShipGroup[] {
  const groups = new Map<number | undefined, ShipGroup>();
  for (const ship of counts) {
    const groupId = groupOf(ship.id);
    const group = groups.get(groupId) ?? { groupId, count: 0, ships: [] };
    group.count += ship.count;
    group.ships.push(ship);
    groups.set(groupId, group);
  }
  return [...groups.values()].sort(
    (a, b) => b.count - a.count || (a.groupId ?? 0) - (b.groupId ?? 0),
  );
}

/** "Wing 1 / Squad 2", or the part of it that applies. */
export function positionName(
  row: Pick<FleetRow, "wingId" | "squadId">,
  wings: FleetRoster["wings"] | undefined,
): string {
  const wing = wings?.find(({ id }) => id === row.wingId);
  const squad = wing?.squads.find(({ id }) => id === row.squadId);
  return [wing?.name, squad?.name].filter(Boolean).join(" / ");
}
