import type { FleetMembership } from "./membership";
import type {
  DirectPeer,
  FleetSyncRequest,
  FleetSyncResponse,
  IncomingSignal,
} from "./protocol";
import type { FleetShare, FleetShareEntry } from "./share";
import type { redis as KvRedis } from "~/lib/kv";
import { FLEET_SHARE_TTL_SECONDS, peerIdOf } from "./protocol";
import { isEmptyShare, shareVisibleTo, withoutForgedRoster } from "./share";

type Redis = typeof KvRedis;

/** A hash value stamped with when its page last synced. */
interface Stamped<T> {
  at: number;
  value: T;
}

/** Signals waiting for one peer, beyond which the oldest are dropped. */
const MAX_WAITING_SIGNALS = 300;

const sharesKey = (fleetId: number) => `fleet:${fleetId}:shares`;
const peersKey = (fleetId: number) => `fleet:${fleetId}:peers`;
const signalsKey = (fleetId: number, peerId: string) =>
  `fleet:${fleetId}:signals:${peerId}`;

/** Writes one field and keeps the whole hash alive for another TTL. */
async function put<T>(redis: Redis, key: string, field: string, value: T) {
  const stamped: Stamped<T> = { at: Date.now(), value };
  await redis.hSet(key, field, JSON.stringify(stamped));
  await redis.expire(key, FLEET_SHARE_TTL_SECONDS);
}

/**
 * Every live field of a hash. The hash expires as a whole, and any page
 * syncing keeps it alive, so fields whose own page stopped are dropped here.
 */
async function readLive<T>(redis: Redis, key: string): Promise<[string, T][]> {
  const all = await redis.hGetAll(key);
  const oldest = Date.now() - FLEET_SHARE_TTL_SECONDS * 1000;
  const live: [string, T][] = [];
  const stale: string[] = [];
  for (const [field, raw] of Object.entries(all)) {
    const { at, value } = JSON.parse(raw) as Stamped<T>;
    if (at >= oldest) live.push([field, value]);
    else stale.push(field);
  }
  if (stale.length > 0) await redis.hDel(key, stale);
  return live;
}

/** Removes what a pilot shared through the server in a fleet they left. */
export async function forgetShare(
  redis: Redis,
  fleetId: number,
  characterId: number,
): Promise<void> {
  await redis.hDel(sharesKey(fleetId), String(characterId));
}

async function syncDirect(
  redis: Redis,
  characterId: number,
  membership: FleetMembership,
  direct: NonNullable<FleetSyncRequest["direct"]>,
): Promise<NonNullable<FleetSyncResponse["direct"]>> {
  const { fleetId, isLeader } = membership;
  const self = peerIdOf(characterId, direct.sessionId);
  if (direct.isLeaving) {
    await redis.hDel(peersKey(fleetId), self);
    return { peers: [], signals: [] };
  }
  await put<DirectPeer>(redis, peersKey(fleetId), self, {
    peerId: self,
    characterId,
    isLeader,
  });
  const peers = (await readLive<DirectPeer>(redis, peersKey(fleetId)))
    .map(([, peer]) => peer)
    .filter((peer) => peer.peerId !== self);

  // Only to peers of this same fleet, and stamped with the sender the server
  // verified. A connection made from these is therefore with that pilot: its
  // encryption is keyed to the fingerprint inside the SDP.
  const reachable = new Set(peers.map((peer) => peer.peerId));
  for (const { to, ...signal } of direct.signals) {
    if (!reachable.has(to)) continue;
    const key = signalsKey(fleetId, to);
    const incoming: IncomingSignal = { from: self, ...signal };
    await redis.rPush(key, JSON.stringify(incoming));
    await redis.lTrim(key, -MAX_WAITING_SIGNALS, -1);
    await redis.expire(key, FLEET_SHARE_TTL_SECONDS);
  }

  const waiting = await redis.lPopCount(
    signalsKey(fleetId, self),
    MAX_WAITING_SIGNALS,
  );
  return {
    peers,
    signals: (waiting ?? []).map((raw) => JSON.parse(raw) as IncomingSignal),
  };
}

/** Publishes what one pilot shares, and collects what they may see. */
export async function syncFleet(
  redis: Redis,
  characterId: number,
  membership: FleetMembership,
  request: FleetSyncRequest,
): Promise<FleetSyncResponse> {
  const { fleetId, bossId } = membership;
  const share = request.share && withoutForgedRoster(request.share, membership);
  if (share && !isEmptyShare(share)) {
    await put<FleetShare>(
      redis,
      sharesKey(fleetId),
      String(characterId),
      share,
    );
  } else {
    await forgetShare(redis, fleetId, characterId);
  }

  const shares = (
    await readLive<FleetShare>(redis, sharesKey(fleetId))
  ).flatMap(([field, theirs]): FleetShareEntry[] => {
    const theirId = Number(field);
    if (theirId === characterId) return [];
    const visible = shareVisibleTo(theirs, membership);
    return visible ? [{ characterId: theirId, share: visible }] : [];
  });

  return {
    fleetId,
    bossId,
    shares,
    ...(request.direct && {
      direct: await syncDirect(redis, characterId, membership, request.direct),
    }),
  };
}
