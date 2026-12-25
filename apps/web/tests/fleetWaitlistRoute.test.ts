/** @jest-environment node */
import { beforeEach, describe, expect, it, jest } from "@jest/globals";

import type * as PilotRouteModule from "../app/api/fleet/waitlist/[code]/route";
import type * as LeaderRouteModule from "../app/api/fleet/waitlist/route";
import type {
  LeaderAction,
  LeaderWaitlist,
  PilotAction,
  WaitlistEntry,
  WaitlistSummary,
} from "~/lib/fleet/waitlist";
import {
  MAX_WAITLIST_ENTRIES,
  waitColor,
  waitText,
} from "~/lib/fleet/waitlist";
import { FakeRedis } from "./fakeRedis";

let mockRedis = new FakeRedis();
jest.mock("~/lib/kv", () => ({
  get redis() {
    return mockRedis;
  },
}));
jest.mock("~/env", () => ({ env: { EVE_CLIENT_ID: "our-client" } }));
jest.mock("@jitaspace/auth-utils", () => ({
  verifyEveSsoAccessToken: (token: string) => {
    const id = /^token-(\d+)$/.exec(token)?.[1];
    if (!id) throw new Error("bad token");
    return { sub: `CHARACTER:EVE:${id}` };
  },
}));
const mockEsiFleet = jest.fn<(id: number) => Promise<unknown>>();
jest.mock("@jitaspace/esi-client", () => ({
  getCharactersCharacterIdFleet: (id: number) => mockEsiFleet(id),
}));

const BOSS = 1;
const COMMANDER = 2;
const MEMBER = 3;
const OTHER_BOSS = 4;
const ALICE = 10;
const BOB = 11;

const membership = (fleet_id: number, fleet_boss_id: number, role: string) => ({
  fleet_id,
  fleet_boss_id,
  role,
});
const fleets = new Map<number, ReturnType<typeof membership>>();

const request = (body: unknown, characterId?: number) =>
  new Request("https://www.jita.space/api/fleet/waitlist", {
    method: "POST",
    body: JSON.stringify(body),
    headers: characterId
      ? { authorization: `Bearer token-${characterId}` }
      : {},
  });
const leaderRoute =
  require("../app/api/fleet/waitlist/route") as typeof LeaderRouteModule;
const pilotRoute =
  require("../app/api/fleet/waitlist/[code]/route") as typeof PilotRouteModule;

const lead = (characterId: number, action: LeaderAction) =>
  leaderRoute.POST(request(action, characterId));
const waitlistOf = async (characterId: number, action: LeaderAction) => {
  const response = await lead(characterId, action);
  expect(response.status).toBe(200);
  return ((await response.json()) as { waitlist: LeaderWaitlist | null })
    .waitlist;
};
const open = async (message = "") => {
  const waitlist = await waitlistOf(BOSS, { action: "open", message });
  if (!waitlist) throw new Error("not opened");
  return waitlist.code;
};
const context = (code: string) => ({ params: Promise.resolve({ code }) });
const act = (code: string, characterId: number, action: PilotAction) =>
  pilotRoute.POST(request(action, characterId), context(code));
const entryOf = async (code: string, characterId: number) => {
  const response = await act(code, characterId, { action: "read" });
  return ((await response.json()) as { entry: WaitlistEntry | null }).entry;
};
const summaryOf = async (code: string) =>
  (await (
    await pilotRoute.GET(request({}), context(code))
  ).json()) as WaitlistSummary;

const application = (shipTypeId = 587, note = "") => ({
  fit: {
    id: "7",
    name: "Secret fit",
    shipTypeId,
    items: [{ typeId: 2, flag: "HiSlot0", quantity: 1 }],
  },
  skills: { canFly: true, missingSkills: 0 },
  note,
});
const join = (code: string, characterId: number, shipTypeId?: number) =>
  act(code, characterId, {
    action: "join",
    application: application(shipTypeId, "my note"),
  });
const review = async (
  code: string,
  characterId: number,
  status: "approved" | "rejected" | "invited",
  reason?: string,
) =>
  waitlistOf(BOSS, {
    action: "review",
    characterId,
    revision: (await entryOf(code, characterId))?.revision ?? "",
    status,
    reason,
  });

beforeEach(() => {
  jest.useFakeTimers({ now: Date.parse("2026-12-25T12:00:00Z") });
  mockRedis = new FakeRedis();
  fleets.clear();
  fleets.set(BOSS, membership(100, BOSS, "squad_member"));
  fleets.set(COMMANDER, membership(100, BOSS, "fleet_commander"));
  fleets.set(MEMBER, membership(100, BOSS, "squad_member"));
  fleets.set(OTHER_BOSS, membership(200, OTHER_BOSS, "fleet_commander"));
  mockEsiFleet.mockReset().mockImplementation((id) => {
    const data = fleets.get(id);
    if (data) return Promise.resolve({ data });
    return Promise.reject(
      Object.assign(new Error("404"), { response: { status: 404 } }),
    );
  });
});

describe("who runs a waitlist", () => {
  it("refuses a request without a valid token", async () => {
    const response = await leaderRoute.POST(request({ action: "read" }));
    expect(response.status).toBe(401);
  });

  it.each([
    ["a pilot in no fleet", ALICE, 404],
    ["a member who does not lead it", MEMBER, 403],
  ])("refuses %s", async (_name, characterId, status) => {
    await open();
    const response = await lead(characterId, { action: "read" });
    expect(response.status).toBe(status);
  });

  it("gives the fleet commander the boss's waitlist", async () => {
    const code = await open();
    expect(await waitlistOf(COMMANDER, { action: "read" })).toMatchObject({
      code,
    });
  });

  it("keeps the leaders of other fleets out", async () => {
    const code = await open();
    await join(code, ALICE);
    expect(await waitlistOf(OTHER_BOSS, { action: "read" })).toBeNull();
    await waitlistOf(OTHER_BOSS, { action: "remove", characterId: ALICE });
    await waitlistOf(OTHER_BOSS, { action: "close" });
    expect(await entryOf(code, ALICE)).not.toBeNull();
  });

  it("opens one waitlist per fleet", async () => {
    const code = await open("First");
    expect(
      await waitlistOf(COMMANDER, { action: "open", message: "Second" }),
    ).toMatchObject({ code, message: "First" });
  });

  it("names the new boss after the fleet changes hands", async () => {
    const code = await open();
    fleets.set(COMMANDER, membership(100, COMMANDER, "fleet_commander"));
    await waitlistOf(COMMANDER, { action: "read" });
    expect((await summaryOf(code)).bossId).toBe(COMMANDER);
  });
});

describe("signing up", () => {
  it("needs a valid token and a waitlist that exists", async () => {
    const code = await open();
    const anonymous = await pilotRoute.POST(
      request({ action: "read" }),
      context(code),
    );
    expect(anonymous.status).toBe(401);
    expect((await join("AAAAAAAAAAAA", ALICE)).status).toBe(404);
    expect((await join("../fleet:100", ALICE)).status).toBe(404);
  });

  it("does not ask for the pilot's fleet", async () => {
    const code = await open();
    mockEsiFleet.mockClear();
    expect((await join(code, ALICE)).status).toBe(200);
    expect(mockEsiFleet).not.toHaveBeenCalled();
  });

  it("signs up the token's pilot only", async () => {
    const code = await open();
    await join(code, ALICE);
    expect(await entryOf(code, ALICE)).toMatchObject({ status: "pending" });
    expect(await entryOf(code, BOB)).toBeNull();
    await act(code, BOB, { action: "leave" });
    expect(await entryOf(code, ALICE)).not.toBeNull();
  });

  it("keeps the place in time but not the approval after a change", async () => {
    const code = await open();
    await join(code, ALICE);
    await review(code, ALICE, "approved");
    const before = await entryOf(code, ALICE);
    expect(before?.status).toBe("approved");
    jest.advanceTimersByTime(60_000);
    await join(code, ALICE, 603);
    expect(await entryOf(code, ALICE)).toMatchObject({
      status: "pending",
      joinedAt: before?.joinedAt,
      fit: { shipTypeId: 603 },
    });
  });

  it("takes nobody new while paused, but lets who is on it change", async () => {
    const code = await open();
    await join(code, ALICE);
    await waitlistOf(BOSS, { action: "update", isOpen: false });
    expect((await join(code, BOB)).status).toBe(409);
    expect((await join(code, ALICE, 603)).status).toBe(200);
  });

  it("stops at the limit", async () => {
    const code = await open();
    for (let index = 0; index < MAX_WAITLIST_ENTRIES; index += 1) {
      await join(code, 1000 + index);
    }
    const response = await join(code, ALICE);
    expect(await response.json()).toEqual({ error: "full" });
  });
});

describe("what others see", () => {
  it("gives anyone with the link counts, not names, fits or notes", async () => {
    const code = await open("Shield only");
    await join(code, ALICE);
    await join(code, BOB);
    await join(code, 12, 603);
    const summary = await summaryOf(code);
    expect(summary).toEqual({
      bossId: BOSS,
      isOpen: true,
      message: "Shield only",
      leaderSeenAt: Date.now(),
      waiting: 3,
      longestWaitSince: Date.now(),
      ships: [
        { id: 587, count: 2 },
        { id: 603, count: 1 },
      ],
    });
  });

  it("gives leaders the whole application, longest wait first", async () => {
    const code = await open();
    await join(code, BOB);
    jest.advanceTimersByTime(60_000);
    await join(code, ALICE);
    const waitlist = await waitlistOf(COMMANDER, { action: "read" });
    expect(waitlist?.entries).toMatchObject([
      { characterId: BOB, note: "my note", fit: { name: "Secret fit" } },
      { characterId: ALICE },
    ]);
  });
});

describe("reviewing", () => {
  it("tells the pilot why they were turned down", async () => {
    const code = await open();
    await join(code, ALICE);
    await review(code, ALICE, "rejected", "Needs a tank");
    expect(await entryOf(code, ALICE)).toMatchObject({
      status: "rejected",
      reason: "Needs a tank",
    });
    expect((await summaryOf(code)).waiting).toBe(0);
  });

  it("does not approve a fit that changed since it was looked at", async () => {
    const code = await open();
    await join(code, ALICE);
    const revision = (await entryOf(code, ALICE))?.revision ?? "";
    await join(code, ALICE, 603);
    const response = await lead(BOSS, {
      action: "review",
      characterId: ALICE,
      revision,
      status: "approved",
    });
    expect(response.status).toBe(409);
    expect(await entryOf(code, ALICE)).toMatchObject({ status: "pending" });
  });

  it("drops who is in the fleet by now, on the boss's word only", async () => {
    const code = await open();
    await join(code, ALICE);
    await join(code, BOB);
    await waitlistOf(COMMANDER, { action: "read", inFleet: [ALICE] });
    expect(await entryOf(code, ALICE)).not.toBeNull();
    const waitlist = await waitlistOf(BOSS, {
      action: "read",
      inFleet: [BOSS, ALICE],
    });
    expect(waitlist?.entries.map(({ characterId }) => characterId)).toEqual([
      BOB,
    ]);
  });

  it("leaves nothing behind when closed", async () => {
    const code = await open();
    await join(code, ALICE);
    expect(await waitlistOf(BOSS, { action: "close" })).toBeNull();
    const response = await pilotRoute.GET(request({}), context(code));
    expect(response.status).toBe(404);
    const keys = [...mockRedis.strings.keys(), ...mockRedis.hashes.keys()];
    expect(keys.filter((key) => key.includes("waitlist"))).toEqual([]);
  });
});

describe("how long a wait is", () => {
  it.each([
    [-5_000, "0 min", "green"],
    [9 * 60_000, "9 min", "green"],
    [10 * 60_000, "10 min", "yellow"],
    [20 * 60_000, "20 min", "red"],
    [60 * 60_000, "1 h", "red"],
    [80 * 60_000, "1 h 20 min", "red"],
  ])("puts %i ms as %s, in %s", (waited, text, color) => {
    expect(waitText(waited)).toBe(text);
    expect(waitColor(waited)).toBe(color);
  });
});
