import { z } from "zod";

import type { FleetShareEntry } from "./share";
import { fleetShareSchema } from "./share";

/**
 * `POST /api/fleet/sync`: one pilot's page tells the server what it shares and
 * hears back what the rest of the fleet shares with it. Called every few
 * seconds, so it doubles as the heartbeat that keeps a share alive.
 */

/** How often a page syncs. ESI refreshes locations and ships as often. */
export const FLEET_SYNC_INTERVAL_MS = 5 * 1000;

/**
 * How long the server keeps a share after its page last synced. Browsers slow
 * the timers of a page in the background to about one a minute, and the page
 * usually is in the background, behind the game.
 */
export const FLEET_SHARE_TTL_SECONDS = 150;

/** The most bytes a sync may send, and a browser accepts from another. */
export const MAX_FLEET_MESSAGE_BYTES = 256 * 1024;

/** One page of one pilot; a pilot with two tabs open is two peers. */
export const peerIdSchema = z.string().regex(/^\d{1,16}:[\da-f-]{36}$/);

/**
 * One half of setting up a direct connection. The server passes it on without
 * reading it. `offerId` ties an answer to the offer it answers.
 */
const signalBodySchema = {
  type: z.enum(["offer", "answer"]),
  offerId: z.uuid(),
  sdp: z.string().max(16 * 1024),
};
export const outgoingSignalSchema = z.object({
  to: peerIdSchema,
  ...signalBodySchema,
});

export const fleetSyncRequestSchema = z.object({
  /** What to publish through the server. Absent withdraws it. */
  share: fleetShareSchema.optional(),
  /** Present while the page takes part in direct connections. */
  direct: z
    .object({
      sessionId: z.uuid(),
      signals: z.array(outgoingSignalSchema).max(32),
      /** The page is closing, so the others need not try to reach it. */
      isLeaving: z.boolean().optional(),
    })
    .optional(),
});

export type OutgoingSignal = z.infer<typeof outgoingSignalSchema>;
export type FleetSyncRequest = z.infer<typeof fleetSyncRequestSchema>;

export interface IncomingSignal extends Omit<OutgoingSignal, "to"> {
  from: string;
}

export interface DirectPeer {
  peerId: string;
  characterId: number;
  /** Vouched for by the server, from the peer's own ESI answer. */
  isLeader: boolean;
}

export interface FleetSyncResponse {
  fleetId: number;
  bossId: number;
  shares: FleetShareEntry[];
  direct?: { peers: DirectPeer[]; signals: IncomingSignal[] };
}

export const peerIdOf = (characterId: number, sessionId: string) =>
  `${characterId}:${sessionId}`;
