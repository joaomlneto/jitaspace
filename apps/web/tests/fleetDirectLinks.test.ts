/** @jest-environment node */
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import type { DirectPeer, IncomingSignal } from "~/lib/fleet/protocol";
import type { FleetShare } from "~/lib/fleet/share";
import { DirectLinks } from "~/lib/fleet/directLinks";
import { peerIdOf } from "~/lib/fleet/protocol";

class FakeChannel {
  readyState = "connecting";
  other?: FakeChannel;
  sent: string[] = [];
  onopen?: () => void;
  onclose?: () => void;
  onmessage?: (event: { data: unknown }) => void;
  open() {
    this.readyState = "open";
    this.onopen?.();
  }
  send(data: string) {
    this.sent.push(data);
    this.other?.onmessage?.({ data });
  }
  close() {
    if (this.readyState === "closed") return;
    this.readyState = "closed";
    this.other?.close();
    this.onclose?.();
  }
}

/** Connects two sides once the answer to an offer arrives, as a browser does. */
class FakeConnection {
  static byOffer = new Map<string, FakeConnection>();
  static count = 0;
  readonly id = `sdp-${FakeConnection.count++}`;
  iceGatheringState = "complete";
  connectionState = "new";
  localDescription: { sdp: string } | null = null;
  channel?: FakeChannel;
  ondatachannel?: (event: { channel: FakeChannel }) => void;
  onconnectionstatechange?: () => void;
  remote?: string;

  createDataChannel() {
    return (this.channel = new FakeChannel());
  }
  createOffer = () => Promise.resolve({ type: "offer", sdp: this.id });
  createAnswer = () => Promise.resolve({ type: "answer", sdp: this.id });
  setLocalDescription(description: { sdp: string }) {
    this.localDescription = description;
    FakeConnection.byOffer.set(description.sdp, this);
    return Promise.resolve();
  }
  setRemoteDescription({ type, sdp }: { type: string; sdp: string }) {
    this.remote = sdp;
    const other = FakeConnection.byOffer.get(sdp);
    if (type === "answer" && other && this.channel) {
      const theirs = new FakeChannel();
      theirs.other = this.channel;
      this.channel.other = theirs;
      other.ondatachannel?.({ channel: theirs });
      theirs.open();
      this.channel.open();
    }
    return Promise.resolve();
  }
  addEventListener = () => undefined;
  close() {
    this.channel?.close();
  }
}

const LOW = 1;
const HIGH = 2;
const session = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const peer = (characterId: number, isLeader = false): DirectPeer => ({
  peerId: peerIdOf(characterId, session(characterId)),
  characterId,
  isLeader,
});
const make = (characterId: number) =>
  new DirectLinks({
    selfId: peer(characterId).peerId,
    onChange: jest.fn(),
    onSignal: jest.fn(),
    createConnection: () =>
      new FakeConnection() as unknown as RTCPeerConnection,
  });
const settle = () => jest.advanceTimersByTimeAsync(0);

/** What the server does with signals: hand each to who it is for. */
async function relay(from: DirectLinks, fromId: number, to: DirectLinks) {
  await settle();
  const signals: IncomingSignal[] = from
    .takeSignals(32)
    .map(({ to: _to, ...signal }) => ({
      from: peer(fromId).peerId,
      ...signal,
    }));
  await to.receive(signals);
  await settle();
  return signals.map(({ type }) => type);
}

async function connect(
  low: DirectLinks,
  high: DirectLinks,
  { lowLeads = false, highLeads = false } = {},
) {
  low.setPeers([peer(HIGH, highLeads)]);
  high.setPeers([peer(LOW, lowLeads)]);
  await relay(low, LOW, high);
  await relay(high, HIGH, low);
}

const share: FleetShare = {
  pilot: { audience: "leaders", online: true },
  fits: [{ id: "1", name: "Shield", shipTypeId: 587, items: [] }],
};

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

describe("DirectLinks", () => {
  it("connects with one offer and one answer, the lower id calling", async () => {
    const low = make(LOW);
    const high = make(HIGH);
    low.setPeers([peer(HIGH)]);
    high.setPeers([peer(LOW)]);
    expect(await relay(high, HIGH, low)).toEqual([]);
    expect(await relay(low, LOW, high)).toEqual(["offer"]);
    expect(await relay(high, HIGH, low)).toEqual(["answer"]);
    expect(low.states).toEqual([{ characterId: HIGH, state: "open" }]);
    expect(high.states).toEqual([{ characterId: LOW, state: "open" }]);
  });

  it("sends each side only what it may see", async () => {
    const low = make(LOW);
    const high = make(HIGH);
    low.setShare(share);
    high.setShare(share);
    await connect(low, high, { lowLeads: true });
    expect(low.entries).toEqual([{ characterId: HIGH, share }]);
    expect(high.entries).toEqual([
      { characterId: LOW, share: { fits: share.fits } },
    ]);
  });

  it("widens and narrows what a peer sees as its role changes", async () => {
    const low = make(LOW);
    const high = make(HIGH);
    high.setShare(share);
    await connect(low, high);
    expect(low.entries[0]?.share.pilot).toBeUndefined();
    high.setPeers([peer(LOW, true)]);
    expect(low.entries[0]?.share.pilot).toEqual(share.pilot);
    high.setPeers([peer(LOW)]);
    expect(low.entries[0]?.share.pilot).toBeUndefined();
  });

  it("takes a share back", async () => {
    const low = make(LOW);
    const high = make(HIGH);
    high.setShare(share);
    await connect(low, high);
    high.setShare({});
    expect(low.entries).toEqual([{ characterId: HIGH, share: {} }]);
  });

  it("hangs up on a pilot who is no longer a peer", async () => {
    const low = make(LOW);
    const high = make(HIGH);
    high.setShare(share);
    await connect(low, high);
    high.setPeers([]);
    expect(high.states).toEqual([]);
    expect(low.entries).toEqual([]);
    expect(low.states).toEqual([{ characterId: HIGH, state: "failed" }]);
  });

  it("ignores a message that is not a share", async () => {
    const low = make(LOW);
    const high = make(HIGH);
    high.setShare(share);
    await connect(low, high, { lowLeads: true });
    const theirs = [...FakeConnection.byOffer.values()]
      .flatMap(({ channel }) => channel ?? [])
      .at(-1);
    theirs?.onmessage?.({ data: '{"pilot":{"audience":"everyone"}}' });
    theirs?.onmessage?.({ data: "{" });
    theirs?.onmessage?.({ data: new ArrayBuffer(1) });
    expect(low.entries).toEqual([{ characterId: HIGH, share }]);
  });

  it("gives up on an unanswered call and tries again a minute later", async () => {
    const low = make(LOW);
    low.setPeers([peer(HIGH)]);
    await settle();
    expect(low.takeSignals(32)).toHaveLength(1);
    jest.advanceTimersByTime(46 * 1000);
    low.setPeers([peer(HIGH)]);
    expect(low.states[0]?.state).toBe("failed");
    jest.advanceTimersByTime(61 * 1000);
    low.setPeers([peer(HIGH)]);
    await settle();
    expect(low.states[0]?.state).toBe("connecting");
    expect(low.takeSignals(32)).toHaveLength(1);
  });

  it("puts signals back when they could not be delivered", async () => {
    const low = make(LOW);
    low.setPeers([peer(HIGH)]);
    await settle();
    const signals = low.takeSignals(32);
    low.returnSignals(signals);
    expect(low.takeSignals(32)).toEqual(signals);
  });
});
