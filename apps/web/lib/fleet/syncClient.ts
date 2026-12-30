import type { LinkState } from "./directLinks";
import type {
  FleetSyncRequest,
  FleetSyncResponse,
  OutgoingSignal,
} from "./protocol";
import type { FleetShare, FleetShareEntry } from "./share";
import { DirectLinks } from "./directLinks";
import {
  FLEET_SHARE_TTL_SECONDS,
  FLEET_SYNC_INTERVAL_MS,
  peerIdOf,
} from "./protocol";
import { isEmptyShare, withoutForgedRoster } from "./share";

const SYNC_URL = "/api/fleet/sync";
const REQUEST_TIMEOUT_MS = 15 * 1000;
const MAX_SIGNALS_PER_SYNC = 32;
/** Ticking three boxes in a row, or a ship and location landing, is one sync. */
const SETTLE_MS = 300;

export type FleetSyncError = "session" | "not-in-a-fleet" | "unavailable";

export interface FleetSyncUpdate {
  entries: FleetShareEntry[];
  links: { characterId: number; state: LinkState }[];
  error: FleetSyncError | null;
}

export interface FleetSync {
  /** Replaces what this pilot shares, and sends it without waiting its turn. */
  setShare: (share: FleetShare) => void;
  /** Takes back what the server holds. The next sync, if any, puts it back. */
  withdraw: () => void;
  stop: () => void;
}

function errorOf(status: number): FleetSyncError {
  if (status === 401) return "session";
  return status === 404 ? "not-in-a-fleet" : "unavailable";
}

/**
 * Keeps one pilot's page in step with the rest of its fleet: publishes what
 * the pilot shares and reports what the others share, every few seconds, until
 * stopped.
 *
 * With `direct`, the pilot's share goes only over connections between browsers
 * (see `DirectLinks`) and the server is just told that this page is here. What
 * other pilots share through the server still arrives.
 */
export function startFleetSync({
  characterId,
  direct,
  accessToken,
  onUpdate,
}: {
  characterId: number;
  direct: boolean;
  /** Read at each sync: tokens are replaced every 20 minutes. */
  accessToken: () => string | null;
  onUpdate: (update: FleetSyncUpdate) => void;
}): FleetSync {
  let share: FleetShare = {};
  let relayed: FleetShareEntry[] = [];
  let relayedAt = 0;
  let bossId: number | undefined;
  let error: FleetSyncError | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isSyncing = false;
  let isDue = false;
  let isPublished = false;
  let isStopped = false;

  const sessionId = crypto.randomUUID();
  const links = direct
    ? new DirectLinks({
        selfId: peerIdOf(characterId, sessionId),
        onChange: () => report(),
        onSignal: () => syncSoon(),
      })
    : null;

  function report() {
    if (isStopped) return;
    // Out of reach of the server for as long as it would keep a share itself:
    // what it last said no longer says where anyone is.
    if (Date.now() - relayedAt > FLEET_SHARE_TTL_SECONDS * 1000) relayed = [];
    // A pilot heard both ways counts once, by what they said directly. The
    // server drops a roster that is not the boss's; a browser has to itself.
    const entries = new Map(
      [...relayed, ...(links?.entries ?? [])].map((entry) => [
        entry.characterId,
        {
          ...entry,
          share: withoutForgedRoster(entry.share, {
            isBoss: entry.characterId === bossId,
          }),
        },
      ]),
    );
    onUpdate({
      entries: [...entries.values()],
      links: links?.states ?? [],
      error,
    });
  }

  function post(body: FleetSyncRequest, options?: RequestInit) {
    return fetch(SYNC_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken() ?? ""}`,
      },
      body: JSON.stringify(body),
      ...options,
    });
  }

  async function exchange(signals: OutgoingSignal[]): Promise<void> {
    const published = !direct && !isEmptyShare(share);
    // Before the answer: a request that times out may still have arrived.
    isPublished ||= published;
    const response = await post(
      {
        ...(published && { share }),
        ...(links && { direct: { sessionId, signals } }),
      },
      { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
    );
    if (!response.ok) {
      links?.returnSignals(signals);
      error = errorOf(response.status);
      if (error === "not-in-a-fleet") {
        relayed = [];
        links?.setPeers([]);
      }
      return;
    }
    const answer = (await response.json()) as FleetSyncResponse;
    if (isStopped) return;
    isPublished = published;
    error = null;
    relayed = answer.shares;
    relayedAt = Date.now();
    bossId = answer.bossId;
    if (links && answer.direct) {
      links.setPeers(answer.direct.peers);
      await links.receive(answer.direct.signals);
    }
  }

  async function sync(): Promise<void> {
    if (isStopped) return;
    isSyncing = true;
    isDue = false;
    const signals = links?.takeSignals(MAX_SIGNALS_PER_SYNC) ?? [];
    try {
      if (accessToken() === null) {
        links?.returnSignals(signals);
        error = "session";
      } else {
        await exchange(signals);
      }
    } catch {
      links?.returnSignals(signals);
      error = "unavailable";
    }
    isSyncing = false;
    report();
    scheduleNext();
  }

  function scheduleNext() {
    if (isStopped) return;
    timer = setTimeout(
      () => void sync(),
      isDue ? SETTLE_MS : FLEET_SYNC_INTERVAL_MS,
    );
  }

  function withdraw() {
    if (!isPublished && !links) return;
    isPublished = false;
    // `keepalive` lets the request outlive the page it is sent from. If it
    // fails, the server forgets the share by itself shortly after.
    post(links ? { direct: { sessionId, signals: [], isLeaving: true } } : {}, {
      keepalive: true,
    }).catch(() => undefined);
  }

  function syncSoon() {
    if (isStopped) return;
    if (isSyncing) {
      isDue = true;
      return;
    }
    clearTimeout(timer);
    timer = setTimeout(() => void sync(), SETTLE_MS);
  }

  // The first request then already carries the share set right after starting.
  syncSoon();

  return {
    setShare(next) {
      if (JSON.stringify(next) === JSON.stringify(share)) return;
      share = next;
      if (links) links.setShare(next);
      else syncSoon();
    },
    withdraw,
    stop() {
      if (isStopped) return;
      withdraw();
      isStopped = true;
      clearTimeout(timer);
      links?.close();
    },
  };
}
