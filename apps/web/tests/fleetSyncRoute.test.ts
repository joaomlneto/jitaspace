/** @jest-environment node */
import { beforeEach, describe, expect, it, jest } from "@jest/globals";

import type * as RouteModule from "../app/api/fleet/sync/route";
import type { FleetSyncRequest, FleetSyncResponse } from "~/lib/fleet/protocol";
import { FakeRedis } from "./fakeRedis";

let mockRedis = new FakeRedis();
jest.mock("~/lib/kv", () => ({
  get redis() {
    return mockRedis;
  },
}));
jest.mock("~/env", () => ({ env: { EVE_CLIENT_ID: "our-client" } }));

const mockVerify = jest.fn<(token: string, options: unknown) => unknown>();
jest.mock("@jitaspace/auth-utils", () => ({
  verifyEveSsoAccessToken: (token: string, options: unknown) =>
    mockVerify(token, options),
}));

const mockEsiFleet =
  jest.fn<(id: number, headers: unknown) => Promise<unknown>>();
jest.mock("@jitaspace/esi-client", () => ({
  getCharactersCharacterIdFleet: (id: number, headers: unknown) =>
    mockEsiFleet(id, headers),
}));

const BOSS = 1;
const ALICE = 2;
const BOB = 3;
const STRANGER = 4;

interface EsiFleet {
  fleet_id: number;
  fleet_boss_id: number;
  role: string;
}
const fleets = new Map<number, EsiFleet>();
const squad = (fleet_id: number): EsiFleet => ({
  fleet_id,
  fleet_boss_id: BOSS,
  role: "squad_member",
});

const post = (body: unknown, authorization?: string) =>
  (require("../app/api/fleet/sync/route") as typeof RouteModule).POST(
    new Request("https://www.jita.space/api/fleet/sync", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: authorization ? { authorization } : {},
    }),
  );
const sync = async (characterId: number, body: FleetSyncRequest = {}) => {
  const response = await post(body, `Bearer token-${characterId}`);
  expect(response.status).toBe(200);
  return (await response.json()) as FleetSyncResponse;
};

beforeEach(() => {
  jest.useFakeTimers({ now: Date.parse("2026-12-24T12:00:00Z") });
  mockRedis = new FakeRedis();
  fleets.clear();
  for (const id of [BOSS, ALICE, BOB]) fleets.set(id, squad(100));
  fleets.set(STRANGER, { ...squad(200), fleet_boss_id: STRANGER });
  mockVerify.mockReset().mockImplementation((token) => {
    const id = /^token-(\d+)$/.exec(token)?.[1];
    if (!id) throw new Error("bad token");
    return { sub: `CHARACTER:EVE:${id}` };
  });
  mockEsiFleet.mockReset().mockImplementation((id) => {
    const data = fleets.get(id);
    if (data) return Promise.resolve({ data });
    return Promise.reject(
      Object.assign(new Error("404"), { response: { status: 404 } }),
    );
  });
});

const pilot = (audience: "leaders" | "fleet") => ({
  share: { pilot: { audience, online: true } },
});

describe("who may sync", () => {
  it("refuses a missing or invalid token before touching anything", async () => {
    expect((await post({})).status).toBe(401);
    expect((await post({}, "Bearer forged")).status).toBe(401);
    expect(mockEsiFleet).not.toHaveBeenCalled();
  });

  it("only accepts tokens issued to this app", async () => {
    await sync(ALICE);
    expect(mockVerify).toHaveBeenCalledWith(`token-${ALICE}`, {
      clientId: "our-client",
    });
  });

  it("answers 404 to a pilot who is in no fleet", async () => {
    fleets.delete(ALICE);
    expect((await post({}, `Bearer token-${ALICE}`)).status).toBe(404);
  });

  it("shares nothing when ESI cannot say which fleet it is", async () => {
    mockEsiFleet.mockRejectedValue(new Error("timeout"));
    const response = await post(pilot("fleet"), `Bearer token-${ALICE}`);
    expect(response.status).toBe(502);
    expect(mockRedis.hashes.size).toBe(0);
  });

  it.each([
    ["not JSON", "{", 400],
    ["not a sync", { share: { pilot: {} } }, 400],
    ["too large", "x".repeat(256 * 1024 + 1), 413],
  ])("refuses a body that is %s", async (_name, body, status) => {
    expect((await post(body, `Bearer token-${ALICE}`)).status).toBe(status);
  });
});

describe("what the fleet hears", () => {
  it("tells leaders everything, others only what is for them", async () => {
    await sync(ALICE, pilot("leaders"));
    await sync(BOB, pilot("fleet"));

    expect((await sync(BOSS)).shares.map((s) => s.characterId)).toEqual([
      ALICE,
      BOB,
    ]);
    expect((await sync(ALICE)).shares.map((s) => s.characterId)).toEqual([BOB]);
    expect((await sync(BOB, pilot("fleet"))).shares).toEqual([]);
  });

  it("counts the pilot in the fleet commander position as a leader", async () => {
    await sync(ALICE, pilot("leaders"));
    fleets.set(BOB, { ...squad(100), role: "fleet_commander" });
    expect((await sync(BOB)).shares).toHaveLength(1);
  });

  it("keeps fleets apart", async () => {
    await sync(ALICE, pilot("fleet"));
    expect((await sync(STRANGER)).shares).toEqual([]);
  });

  it("takes the fleet's structure from its boss alone", async () => {
    const roster = { motd: "o7", wings: [], members: [] };
    await sync(ALICE, { share: { roster } });
    await sync(BOSS, { share: { roster } });
    expect((await sync(BOB)).shares).toEqual([
      { characterId: BOSS, share: { roster } },
    ]);
  });
});

describe("taking it back", () => {
  it("forgets a share once a sync comes without one", async () => {
    await sync(ALICE, pilot("fleet"));
    await sync(ALICE);
    expect((await sync(BOSS)).shares).toEqual([]);
  });

  it("forgets a pilot whose page stopped syncing", async () => {
    await sync(ALICE, pilot("fleet"));
    jest.advanceTimersByTime(151 * 1000);
    expect((await sync(BOSS)).shares).toEqual([]);
  });

  it("removes a pilot's share from the fleet they left", async () => {
    await sync(ALICE, pilot("fleet"));
    fleets.set(ALICE, squad(200));
    jest.advanceTimersByTime(61 * 1000);
    await sync(ALICE, pilot("fleet"));
    expect((await sync(BOSS)).shares).toEqual([]);
    expect((await sync(STRANGER)).shares).toHaveLength(1);
  });

  it("asks ESI about a pilot's fleet at most once a minute", async () => {
    await sync(ALICE);
    await sync(ALICE);
    expect(mockEsiFleet).toHaveBeenCalledTimes(1);
  });
});

describe("introducing browsers to each other", () => {
  const session = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
  const direct = (n: number, signals: unknown[] = []) =>
    ({ direct: { sessionId: session(n), signals } }) as FleetSyncRequest;

  it("lists the peers of the fleet and passes on a signal once", async () => {
    await sync(BOSS, direct(1));
    const { direct: alice } = await sync(ALICE, direct(2));
    expect(alice?.peers).toEqual([
      { peerId: `${BOSS}:${session(1)}`, characterId: BOSS, isLeader: true },
    ]);

    const signal = { type: "offer", offerId: session(9), sdp: "v=0" };
    await sync(ALICE, direct(2, [{ to: `${BOSS}:${session(1)}`, ...signal }]));
    expect((await sync(BOSS, direct(1))).direct?.signals).toEqual([
      // From whoever really sent it, whatever they might have claimed.
      { from: `${ALICE}:${session(2)}`, ...signal },
    ]);
    expect((await sync(BOSS, direct(1))).direct?.signals).toEqual([]);
  });

  it("forgets a page that says it is closing", async () => {
    await sync(ALICE, direct(2));
    await sync(ALICE, {
      direct: { sessionId: session(2), signals: [], isLeaving: true },
    });
    expect((await sync(BOSS, direct(1))).direct?.peers).toEqual([]);
  });

  it("does not carry signals into another fleet", async () => {
    await sync(STRANGER, direct(3));
    await sync(
      ALICE,
      direct(2, [
        {
          to: `${STRANGER}:${session(3)}`,
          type: "offer",
          offerId: session(9),
          sdp: "v=0",
        },
      ]),
    );
    expect(mockRedis.lists.size).toBe(0);
  });
});
