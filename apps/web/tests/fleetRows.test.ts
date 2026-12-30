/** @jest-environment node */
import { describe, expect, it } from "@jest/globals";

import type { FleetMember } from "@jitaspace/hooks";

import {
  countBy,
  groupShips,
  positionName,
  toFleetRows,
  toRoster,
} from "~/lib/fleet/rows";

const BOSS = 1;
const ALICE = 2;
const BOB = 3;

const member = (
  characterId: number,
  overrides: Partial<FleetMember> = {},
): FleetMember => ({
  character_id: characterId,
  join_time: "2026-12-24T12:00:00Z",
  role: "squad_member",
  role_name: "Squad Member",
  ship_type_id: 587,
  solar_system_id: 30000142,
  squad_id: 20,
  takes_fleet_warp: true,
  wing_id: 10,
  ...overrides,
});
const WINGS = [
  { id: 10, name: "Wing 1", squads: [{ id: 20, name: "Squad 1" }] },
];

describe("toRoster", () => {
  it("passes on positions but not where anyone is or what they fly", () => {
    const roster = toRoster([member(ALICE)], WINGS, "o7");
    expect(roster).toEqual({
      motd: "o7",
      wings: WINGS,
      members: [
        { characterId: ALICE, role: "squad_member", wingId: 10, squadId: 20 },
      ],
    });
  });
});

describe("toFleetRows", () => {
  const own = {
    characterId: BOSS,
    role: "fleet_commander" as const,
    wingId: -1,
    squadId: -1,
  };

  it("adds what pilots share to ESI's list", () => {
    const rows = toFleetRows({
      members: [member(BOSS), member(ALICE)],
      entries: [
        {
          characterId: ALICE,
          share: {
            pilot: {
              audience: "leaders",
              status: "ready",
              ship: { typeId: 587, name: "Pointy" },
              location: { solarSystemId: 30000142, structureId: 99 },
            },
          },
        },
      ],
      own: [own],
    });
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({
      characterId: ALICE,
      shipTypeId: 587,
      shipName: "Pointy",
      structureId: 99,
      takesFleetWarp: true,
      pilot: { status: "ready" },
    });
  });

  it("does not pair a ship's name or a dock with another ship or system", () => {
    const [row] = toFleetRows({
      members: [member(ALICE)],
      entries: [
        {
          characterId: ALICE,
          share: {
            pilot: {
              audience: "leaders",
              ship: { typeId: 670, name: "Pod" },
              location: { solarSystemId: 30002187, stationId: 60008494 },
            },
          },
        },
      ],
      own: [],
    });
    expect(row).toMatchObject({ shipTypeId: 587, solarSystemId: 30000142 });
    expect(row?.shipName).toBeUndefined();
    expect(row?.stationId).toBeUndefined();
  });

  it("leaves out a pilot whose share outlived their place in the fleet", () => {
    const rows = toFleetRows({
      members: [member(BOSS)],
      entries: [
        { characterId: BOB, share: { pilot: { audience: "leaders" } } },
      ],
      own: [own],
    });
    expect(rows.map((row) => row.characterId)).toEqual([BOSS]);
  });

  it("lists the boss's roster for everyone else, and whoever shares without one", () => {
    const entries = [
      {
        characterId: BOB,
        share: {
          pilot: {
            audience: "fleet" as const,
            ship: { typeId: 670, name: "Pod" },
          },
        },
      },
    ];
    const mine = { ...own, characterId: ALICE, role: "squad_member" as const };
    expect(
      toFleetRows({ entries, own: [mine] }).map((row) => row.characterId),
    ).toEqual([ALICE, BOB]);

    const roster = toRoster([member(BOSS), member(ALICE), member(BOB)], [], "");
    const rows = toFleetRows({ roster, entries, own: [mine] });
    expect(rows.map((row) => row.characterId)).toEqual([BOSS, ALICE, BOB]);
    expect(rows[2]).toMatchObject({ role: "squad_member", shipTypeId: 670 });
  });
});

it("counts ships, most common first, ignoring pilots we know nothing of", () => {
  const rows = [1, 2, 2, undefined].map((shipTypeId, characterId) => ({
    characterId,
    shipTypeId,
  }));
  expect(countBy(rows, (row) => row.shipTypeId)).toEqual([
    { id: 2, count: 2 },
    { id: 1, count: 1 },
  ]);
});

it("groups hulls by class, the most flown class first", () => {
  const counts = [
    { id: 587, count: 3 },
    { id: 28661, count: 2 },
    { id: 28659, count: 2 },
    { id: 1, count: 1 },
  ];
  const groups: Record<number, number> = { 587: 25, 28661: 900, 28659: 900 };
  expect(groupShips(counts, (id) => groups[id])).toEqual([
    { groupId: 900, count: 4, ships: [counts[1], counts[2]] },
    { groupId: 25, count: 3, ships: [counts[0]] },
    { groupId: undefined, count: 1, ships: [counts[3]] },
  ]);
});

it("names as much of a position as applies", () => {
  expect(positionName({ wingId: 10, squadId: 20 }, WINGS)).toBe(
    "Wing 1 / Squad 1",
  );
  expect(positionName({ wingId: 10, squadId: -1 }, WINGS)).toBe("Wing 1");
  expect(positionName({ wingId: -1, squadId: -1 }, undefined)).toBe("");
});
