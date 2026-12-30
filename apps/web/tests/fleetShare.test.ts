/** @jest-environment node */
import { describe, expect, it } from "@jest/globals";

import type { FleetShare } from "~/lib/fleet/share";
import { flownTypeIds, missingSkills } from "~/lib/fleet/fits";
import {
  fleetShareSchema,
  shareVisibleTo,
  withoutForgedRoster,
} from "~/lib/fleet/share";

const FIT = { id: "1", name: "Shield", shipTypeId: 587, items: [] };
const ROSTER = { motd: "o7", wings: [], members: [] };
const leadersOnly: FleetShare = {
  pilot: { audience: "leaders", online: true },
  fits: [FIT],
};

describe("shareVisibleTo", () => {
  it("shows a leaders-only pilot to leaders alone, and their fits to all", () => {
    expect(shareVisibleTo(leadersOnly, { isLeader: true })).toEqual(
      leadersOnly,
    );
    expect(shareVisibleTo(leadersOnly, { isLeader: false })).toEqual({
      fits: [FIT],
    });
  });

  it("shows a pilot who shares with the fleet to everyone", () => {
    const share: FleetShare = { pilot: { audience: "fleet", online: true } };
    expect(shareVisibleTo(share, { isLeader: false })).toEqual(share);
  });

  it("is nothing when the only thing shared is for others", () => {
    expect(
      shareVisibleTo({ pilot: { audience: "leaders" } }, { isLeader: false }),
    ).toBeNull();
  });
});

describe("withoutForgedRoster", () => {
  it("takes a roster from the boss only", () => {
    const share: FleetShare = { ...leadersOnly, roster: ROSTER };
    expect(withoutForgedRoster(share, { isBoss: true })).toBe(share);
    expect(withoutForgedRoster(share, { isBoss: false })).toEqual(leadersOnly);
  });
});

describe("fleetShareSchema", () => {
  it("drops anything a share is not meant to carry", () => {
    const parsed = fleetShareSchema.parse({
      pilot: { audience: "fleet", skills: [{ skill_id: 1 }] },
      token: "secret",
    });
    expect(parsed).toEqual({ pilot: { audience: "fleet" } });
  });

  it("requires a pilot to say who may see them", () => {
    expect(fleetShareSchema.safeParse({ pilot: {} }).success).toBe(false);
  });

  it("limits how many fits a pilot can post", () => {
    const fits = Array.from({ length: 6 }, (_, i) => ({ ...FIT, id: `${i}` }));
    expect(fleetShareSchema.safeParse({ fits }).success).toBe(false);
    expect(fleetShareSchema.safeParse({ fits: fits.slice(1) }).success).toBe(
      true,
    );
  });
});

describe("checking a fit", () => {
  it("asks about the hull, modules and drones, not the cargo", () => {
    expect(
      flownTypeIds({
        ...FIT,
        items: [
          { typeId: 2, flag: "HiSlot0", quantity: 1 },
          { typeId: 2, flag: "HiSlot1", quantity: 1 },
          { typeId: 3, flag: "DroneBay", quantity: 5 },
          { typeId: 4, flag: "Cargo", quantity: 100 },
        ],
      }),
    ).toEqual([2, 3, 587]);
  });

  it("lists the skills below the level needed, by what is active now", () => {
    expect(
      missingSkills({ 10: 3, 11: 5, 12: 1 }, [
        { skill_id: 10, active_skill_level: 3 },
        { skill_id: 11, active_skill_level: 4 },
      ]),
    ).toEqual([
      { skillId: 11, requiredLevel: 5, activeLevel: 4 },
      { skillId: 12, requiredLevel: 1, activeLevel: 0 },
    ]);
  });
});
