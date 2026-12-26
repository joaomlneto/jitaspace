/** @jest-environment node */
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type { FleetSyncRequest, FleetSyncResponse } from "~/lib/fleet/protocol";
import type { FleetSyncUpdate } from "~/lib/fleet/syncClient";
import { startFleetSync } from "~/lib/fleet/syncClient";

const ALICE = 2;
const BOSS = 1;
const share = { pilot: { audience: "leaders" as const, online: true } };
const answer: FleetSyncResponse = { fleetId: 100, bossId: BOSS, shares: [] };

const mockFetch = jest.fn<typeof fetch>();
const respond = (body: unknown, status = 200) =>
  mockFetch.mockImplementation(() =>
    Promise.resolve(Response.json(body, { status })),
  );
const bodies = () =>
  mockFetch.mock.calls.map(
    ([, init]) => JSON.parse(init?.body as string) as FleetSyncRequest,
  );

let updates: FleetSyncUpdate[] = [];
let token: string | null = "token";
let stop: () => void;
const start = (direct = false) => {
  const sync = startFleetSync({
    characterId: ALICE,
    direct,
    accessToken: () => token,
    onUpdate: (update) => updates.push(update),
  });
  stop = sync.stop;
  return sync;
};
const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  jest.useFakeTimers();
  global.fetch = mockFetch;
  mockFetch.mockReset();
  respond(answer);
  updates = [];
  token = "token";
});
afterEach(() => {
  stop();
  jest.useRealTimers();
});

describe("startFleetSync", () => {
  it("publishes the share and keeps syncing every five seconds", async () => {
    start().setShare(share);
    await pass(300);
    expect(bodies()).toEqual([{ share }]);
    expect(mockFetch.mock.calls[0]?.[1]?.headers).toMatchObject({
      Authorization: "Bearer token",
    });
    await pass(5000);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("sends a change soon, and an unchanged share not at all sooner", async () => {
    const sync = start();
    sync.setShare(share);
    await pass(300);
    sync.setShare({ ...share });
    await pass(400);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    sync.setShare({});
    await pass(300);
    expect(bodies()).toEqual([{ share }, {}]);
  });

  it("does not let a roster pass that is not the boss's", async () => {
    const roster = { motd: "o7", wings: [], members: [] };
    respond({
      ...answer,
      shares: [
        { characterId: BOSS, share: { roster } },
        { characterId: 3, share: { roster } },
      ],
    });
    start();
    await pass(300);
    expect(updates.at(-1)?.entries).toEqual([
      { characterId: BOSS, share: { roster } },
      { characterId: 3, share: {} },
    ]);
  });

  it.each([
    [401, "session"],
    [404, "not-in-a-fleet"],
    [502, "unavailable"],
  ])("reports a %s as %s and keeps trying", async (status, error) => {
    respond({}, status);
    start();
    await pass(300);
    expect(updates.at(-1)?.error).toBe(error);
    respond(answer);
    await pass(5000);
    expect(updates.at(-1)?.error).toBeNull();
  });

  it("keeps what it heard through a blip, but not for good", async () => {
    respond({ ...answer, shares: [{ characterId: BOSS, share }] });
    start();
    await pass(300);
    mockFetch.mockRejectedValue(new Error("offline"));
    await pass(5000);
    expect(updates.at(-1)).toMatchObject({ error: "unavailable" });
    expect(updates.at(-1)?.entries).toHaveLength(1);
    await pass(160 * 1000);
    expect(updates.at(-1)?.entries).toEqual([]);
  });

  it("asks for nothing without a token", async () => {
    token = null;
    start();
    await pass(300);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(updates.at(-1)?.error).toBe("session");
  });

  it("takes the share back when it stops, and then stays quiet", async () => {
    const sync = start();
    sync.setShare(share);
    await pass(300);
    sync.stop();
    expect(bodies().at(-1)).toEqual({});
    expect(mockFetch.mock.calls.at(-1)?.[1]?.keepalive).toBe(true);
    await pass(20 * 1000);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("has nothing to take back when it shared nothing", async () => {
    const sync = start();
    await pass(300);
    sync.stop();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("never sends the share to the server in direct mode", async () => {
    respond({ ...answer, direct: { peers: [], signals: [] } });
    start(true).setShare(share);
    await pass(5300);
    expect(bodies()).toHaveLength(2);
    for (const body of bodies()) {
      expect(body.share).toBeUndefined();
      expect(body.direct?.signals).toEqual([]);
    }
    stop();
    expect(bodies().at(-1)?.direct?.isLeaving).toBe(true);
  });
});
