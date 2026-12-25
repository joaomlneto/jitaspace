import { z } from "zod";

import { sharedFitSchema } from "./share";

/**
 * A fleet's waitlist: pilots who are not in the fleet yet sign up through a
 * link its leaders hand out, and the leaders pick whom to invite.
 *
 * Whoever has the link can sign up and see how many are waiting in what. Who
 * they are, and what they wrote, only the fleet's leaders see.
 */

/** How often pages re-read a waitlist. */
export const WAITLIST_INTERVAL_MS = 10 * 1000;

/** How long a waitlist outlives the last time one of its leaders had it open. */
export const WAITLIST_TTL_SECONDS = 6 * 60 * 60;

export const MAX_WAITLIST_ENTRIES = 100;
export const MAX_WAITLIST_MESSAGE = 500;
export const MAX_WAITLIST_NOTE = 200;

/** The most bytes a request about a waitlist may send. */
export const MAX_WAITLIST_BYTES = 64 * 1024;

/** Random, since the link is all it takes to sign up. */
export const waitlistCodeSchema = z.string().regex(/^[\w-]{12}$/);

const characterId = z.int().positive();
const message = z.string().trim().max(MAX_WAITLIST_MESSAGE);
const note = z.string().trim().max(MAX_WAITLIST_NOTE);

export const WAITLIST_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "invited",
] as const;
export type WaitlistStatus = (typeof WAITLIST_STATUSES)[number];

/** What a pilot signs up with. */
export const waitlistApplicationSchema = z.object({
  /** With no items it is only a hull: the ship they are sitting in. */
  fit: sharedFitSchema,
  /**
   * Their own page's verdict on the fit. The skills it is worked out from stay
   * in their browser, so leaders have only the pilot's word for it.
   */
  skills: z
    .object({ canFly: z.boolean(), missingSkills: z.int().nonnegative() })
    .optional(),
  note,
});
export type WaitlistApplication = z.infer<typeof waitlistApplicationSchema>;

/** `POST /api/fleet/waitlist/<code>`, about the pilot whose token it carries. */
export const pilotActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("read") }),
  z.object({
    action: z.literal("join"),
    application: waitlistApplicationSchema,
  }),
  z.object({ action: z.literal("leave") }),
]);
export type PilotAction = z.infer<typeof pilotActionSchema>;

/** `POST /api/fleet/waitlist`, about the fleet the token's pilot leads. */
export const leaderActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("read"),
    /**
     * Who ESI says is in the fleet by now, and so done waiting. Taken from the
     * boss only: ESI tells nobody else.
     */
    inFleet: z.array(characterId).max(300).optional(),
  }),
  z.object({ action: z.literal("open"), message }),
  z.object({
    action: z.literal("update"),
    isOpen: z.boolean().optional(),
    message: message.optional(),
  }),
  z.object({
    action: z.literal("review"),
    characterId,
    /** What was reviewed, so a fit changed meanwhile is not approved unseen. */
    revision: z.uuid(),
    status: z.enum(["approved", "rejected", "invited"]),
    reason: note.optional(),
  }),
  z.object({ action: z.literal("remove"), characterId }),
  z.object({ action: z.literal("close") }),
]);
export type LeaderAction = z.infer<typeof leaderActionSchema>;

/** A pilot's place on the waitlist. Times are milliseconds since the epoch. */
export interface WaitlistEntry extends WaitlistApplication {
  joinedAt: number;
  /** Changes with every new application, which voids the review of the last. */
  revision: string;
  status: WaitlistStatus;
  /** Why it was turned down. */
  reason?: string;
}

export interface LeaderWaitlistEntry extends WaitlistEntry {
  characterId: number;
  /** When the pilot's own page was last open. */
  seenAt: number;
}

export interface LeaderWaitlist {
  code: string;
  isOpen: boolean;
  message: string;
  entries: LeaderWaitlistEntry[];
}

/** What anyone with the link sees: nobody's name but the boss's. */
export interface WaitlistSummary {
  bossId: number;
  isOpen: boolean;
  message: string;
  /** When a leader's page was last open. */
  leaderSeenAt: number;
  waiting: number;
  longestWaitSince?: number;
  ships: { id: number; count: number }[];
}

export type WaitlistErrorCode =
  | "unauthorized"
  | "not-found"
  | "not-a-leader"
  | "not-in-a-fleet"
  | "closed"
  | "full"
  | "changed"
  | "unavailable";

/** How urgent a wait has become, as colours: under 10, under 20, and over. */
export function waitColor(waitedMs: number): "green" | "yellow" | "red" {
  const minutes = waitedMs / 60_000;
  if (minutes < 10) return "green";
  return minutes < 20 ? "yellow" : "red";
}

/** "5 min", "1 h 20 min". */
export function waitText(waitedMs: number): string {
  const minutes = Math.max(0, Math.floor(waitedMs / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  const hours = `${Math.floor(minutes / 60)} h`;
  return rest > 0 ? `${hours} ${rest} min` : hours;
}
