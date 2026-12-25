import type { DirectPeer, IncomingSignal, OutgoingSignal } from "./protocol";
import type { FleetShare, FleetShareEntry } from "./share";
import { MAX_FLEET_MESSAGE_BYTES } from "./protocol";
import { fleetShareSchema, shareVisibleTo } from "./share";

/**
 * Direct browser-to-browser connections (WebRTC data channels) between the
 * pages of a fleet, for pilots who would rather not share through the server.
 *
 * The server still introduces the two sides (`/api/fleet/sync` passes on one
 * offer and one answer, and vouches for who sent them), but what they then tell
 * each other does not pass through it. Two costs, both stated in the page:
 * each side learns the other's IP address, and some networks (symmetric NAT,
 * strict firewalls) allow no direct connection at all. Getting through those
 * takes a TURN relay, which is a server again, so there is none here.
 */

/** Only tells a browser its own public address; no data goes through it. */
const ICE_SERVERS: RTCIceServer[] = [
  { urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] },
];
/** Enough to hear from the STUN servers; a blocked one never answers. */
const GATHERING_TIMEOUT_MS = 3 * 1000;
/** Offer, answer and connection, each crossing on a page's next sync. */
const CONNECT_TIMEOUT_MS = 45 * 1000;
/** Background pages sync about once a minute, so they get longer to answer. */
const BACKGROUND_CONNECT_TIMEOUT_MS = 180 * 1000;
const RETRY_AFTER_MS = 60 * 1000;
/** Each connection costs a browser memory and traffic; leaders come first. */
const MAX_LINKS = 60;

export type LinkState = "connecting" | "open" | "failed";

interface Link {
  peer: DirectPeer;
  state: LinkState;
  connection?: RTCPeerConnection;
  channel?: RTCDataChannel;
  offerId?: string;
  startedAt: number;
  /** The last message sent, so an unchanged share is not sent again. */
  sent?: string;
  received?: FleetShare;
}

export interface DirectLinksOptions {
  selfId: string;
  onChange: () => void;
  /** There is something for `takeSignals` to pass on. */
  onSignal: () => void;
  createConnection?: () => RTCPeerConnection;
}

export class DirectLinks {
  private readonly links = new Map<string, Link>();
  private outbox: OutgoingSignal[] = [];
  private share: FleetShare = {};
  private closed = false;
  private readonly selfId: string;
  private readonly onChange: () => void;
  private readonly onSignal: () => void;
  private readonly createConnection: () => RTCPeerConnection;

  constructor({
    selfId,
    onChange,
    onSignal,
    createConnection,
  }: DirectLinksOptions) {
    this.selfId = selfId;
    this.onChange = onChange;
    this.onSignal = onSignal;
    this.createConnection =
      createConnection ??
      (() => new RTCPeerConnection({ iceServers: ICE_SERVERS }));
  }

  /** Follow who takes part: drop links to pages that left, open missing ones. */
  setPeers(peers: DirectPeer[]): void {
    const wanted = new Map(
      [...peers]
        .sort((a, b) => Number(b.isLeader) - Number(a.isLeader))
        .slice(0, MAX_LINKS)
        .map((peer) => [peer.peerId, peer]),
    );
    for (const [peerId, link] of this.links) {
      const peer = wanted.get(peerId);
      if (peer) {
        link.peer = peer;
      } else {
        // Its page stopped syncing. An open channel would outlive a pilot's
        // removal from the fleet, so it closes too.
        this.disconnect(link);
        this.links.delete(peerId);
      }
    }
    const now = Date.now();
    const connectTimeout =
      typeof document !== "undefined" && document.hidden
        ? BACKGROUND_CONNECT_TIMEOUT_MS
        : CONNECT_TIMEOUT_MS;
    for (const peer of wanted.values()) {
      const link = this.links.get(peer.peerId);
      if (!link) {
        this.start(peer);
      } else if (
        link.state === "connecting" &&
        now - link.startedAt > connectTimeout
      ) {
        this.fail(link);
      } else if (
        link.state === "failed" &&
        now - link.startedAt > RETRY_AFTER_MS
      ) {
        this.start(peer);
      }
    }
    // A peer's role may have changed, and with it what it may see.
    this.send();
    this.onChange();
  }

  /** What to tell the connected peers, each its permitted part. */
  setShare(share: FleetShare): void {
    this.share = share;
    this.send();
  }

  async receive(signals: IncomingSignal[]): Promise<void> {
    for (const signal of signals) {
      const link = this.links.get(signal.from);
      if (!link) continue;
      try {
        if (signal.type === "offer") await this.accept(link, signal);
        else if (link.offerId === signal.offerId) {
          await link.connection?.setRemoteDescription({
            type: "answer",
            sdp: signal.sdp,
          });
        }
      } catch {
        this.fail(link);
      }
    }
    this.onChange();
  }

  /** The offers and answers to pass on with the next sync. */
  takeSignals(limit: number): OutgoingSignal[] {
    return this.outbox.splice(0, limit);
  }

  /** Puts signals back when the sync carrying them failed. */
  returnSignals(signals: OutgoingSignal[]): void {
    this.outbox = [...signals, ...this.outbox];
  }

  get entries(): FleetShareEntry[] {
    return [...this.links.values()].flatMap(({ peer, state, received }) =>
      state === "open" && received
        ? [{ characterId: peer.characterId, share: received }]
        : [],
    );
  }

  get states(): { characterId: number; state: LinkState }[] {
    return [...this.links.values()].map(({ peer, state }) => ({
      characterId: peer.characterId,
      state,
    }));
  }

  close(): void {
    this.closed = true;
    for (const link of this.links.values()) this.disconnect(link);
    this.links.clear();
    this.outbox = [];
  }

  /** Both sides agree on who calls whom, so they never call each other at once. */
  private isCaller(peerId: string): boolean {
    return this.selfId < peerId;
  }

  private start(peer: DirectPeer): void {
    const link: Link = { peer, state: "connecting", startedAt: Date.now() };
    this.links.set(peer.peerId, link);
    if (this.isCaller(peer.peerId)) {
      this.call(link).catch(() => this.fail(link));
    }
  }

  private async call(link: Link): Promise<void> {
    const connection = this.connect(link);
    this.adopt(link, connection.createDataChannel("fleet"));
    link.offerId = crypto.randomUUID();
    await connection.setLocalDescription(await connection.createOffer());
    await this.post(link, connection, "offer", link.offerId);
  }

  private async accept(link: Link, offer: IncomingSignal): Promise<void> {
    if (this.isCaller(link.peer.peerId)) return;
    // A new offer replaces whatever this link was: the other side has retried.
    this.disconnect(link);
    link.state = "connecting";
    link.startedAt = Date.now();
    link.offerId = offer.offerId;
    const connection = this.connect(link);
    connection.ondatachannel = ({ channel }) => this.adopt(link, channel);
    await connection.setRemoteDescription({ type: "offer", sdp: offer.sdp });
    await connection.setLocalDescription(await connection.createAnswer());
    await this.post(link, connection, "answer", offer.offerId);
  }

  private connect(link: Link): RTCPeerConnection {
    const connection = this.createConnection();
    link.connection = connection;
    connection.onconnectionstatechange = () => {
      if (
        link.connection === connection &&
        connection.connectionState === "failed"
      ) {
        this.fail(link);
      }
    };
    return connection;
  }

  /**
   * Queues a description once its addresses are gathered. Sending it whole
   * takes one message each way, where trickling them would take a sync each.
   */
  private async post(
    link: Link,
    connection: RTCPeerConnection,
    type: "offer" | "answer",
    offerId: string,
  ): Promise<void> {
    if (connection.iceGatheringState !== "complete") {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, GATHERING_TIMEOUT_MS);
        connection.addEventListener("icegatheringstatechange", () => {
          if (connection.iceGatheringState !== "complete") return;
          clearTimeout(timer);
          resolve();
        });
      });
    }
    const sdp = connection.localDescription?.sdp;
    if (this.closed || link.connection !== connection || !sdp) return;
    this.outbox.push({ to: link.peer.peerId, type, offerId, sdp });
    this.onSignal();
  }

  private adopt(link: Link, channel: RTCDataChannel): void {
    link.channel = channel;
    channel.onopen = () => {
      if (link.channel !== channel) return;
      link.state = "open";
      link.sent = undefined;
      this.send();
      this.onChange();
    };
    channel.onclose = () => {
      if (link.channel === channel) this.fail(link);
    };
    channel.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (link.channel !== channel) return;
      const share = parseMessage(data);
      if (!share) return;
      link.received = share;
      this.onChange();
    };
  }

  private send(): void {
    for (const link of this.links.values()) {
      if (link.state !== "open" || link.channel?.readyState !== "open") {
        continue;
      }
      // An empty message too: it withdraws what was shared before.
      const message = JSON.stringify(
        shareVisibleTo(this.share, link.peer) ?? {},
      );
      if (message === link.sent) continue;
      try {
        link.channel.send(message);
        link.sent = message;
      } catch {
        this.fail(link);
      }
    }
  }

  private fail(link: Link): void {
    this.disconnect(link);
    link.state = "failed";
    link.startedAt = Date.now();
    if (!this.closed) this.onChange();
  }

  private disconnect(link: Link): void {
    const { channel, connection } = link;
    link.channel = undefined;
    link.connection = undefined;
    link.received = undefined;
    link.sent = undefined;
    channel?.close();
    connection?.close();
  }
}

/** Another browser's message, or `null` if it is not a share. */
function parseMessage(data: unknown): FleetShare | null {
  if (typeof data !== "string" || data.length > MAX_FLEET_MESSAGE_BYTES) {
    return null;
  }
  try {
    return fleetShareSchema.safeParse(JSON.parse(data)).data ?? null;
  } catch {
    return null;
  }
}
