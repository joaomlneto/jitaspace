import { z } from "zod";

/**
 * What fleet members tell each other through the fleet page, and who may see
 * it. Pure, and used on both sides: the server validates and filters with it,
 * and so does a browser talking to another one directly.
 */

/** How many fits one pilot can have posted at a time. */
export const MAX_POSTED_FITS = 5;

const id = z.int().positive();

export const sharedFitSchema = z.object({
  /** Unique among one pilot's posted fits. */
  id: z.string().min(1).max(64),
  name: z.string().max(100),
  shipTypeId: id,
  items: z
    .array(
      z.object({
        typeId: id,
        flag: z.string().max(20),
        quantity: z.int().positive(),
      }),
    )
    .max(255),
});

export const fleetRosterSchema = z.object({
  motd: z.string().max(8000),
  wings: z
    .array(
      z.object({
        id: z.int(),
        name: z.string().max(100),
        squads: z
          .array(z.object({ id: z.int(), name: z.string().max(100) }))
          .max(50),
      }),
    )
    .max(50),
  members: z
    .array(
      z.object({
        characterId: id,
        role: z.enum([
          "fleet_commander",
          "wing_commander",
          "squad_commander",
          "squad_member",
        ]),
        wingId: z.int(),
        squadId: z.int(),
      }),
    )
    .max(300),
});

export const pilotInfoSchema = z.object({
  /** Who may see this pilot's info: the fleet's leaders, or everyone in it. */
  audience: z.enum(["leaders", "fleet"]),
  status: z.enum(["ready", "not_ready"]).optional(),
  online: z.boolean().optional(),
  ship: z.object({ typeId: id, name: z.string().max(100) }).optional(),
  location: z
    .object({
      solarSystemId: id,
      stationId: id.optional(),
      structureId: id.optional(),
    })
    .optional(),
  /**
   * Whether the pilot can fly each fit posted in the fleet, by `fitKey`. Only
   * the verdict: the skills it is worked out from stay in their browser.
   */
  fitChecks: z
    .record(
      z.string().max(100),
      z.object({ canFly: z.boolean(), missingSkills: z.int().nonnegative() }),
    )
    .refine((checks) => Object.keys(checks).length <= 100)
    .optional(),
});

export const fleetShareSchema = z.object({
  /** About the pilot. Shown to the audience they chose. */
  pilot: pilotInfoSchema.optional(),
  /** Fits the pilot posted. Posting one shows it to the whole fleet. */
  fits: z.array(sharedFitSchema).max(MAX_POSTED_FITS).optional(),
  /**
   * The fleet's structure, which ESI tells only the boss. Accepted from the
   * boss alone, and shown to the whole fleet, as the game's fleet window does.
   */
  roster: fleetRosterSchema.optional(),
});

export type SharedFit = z.infer<typeof sharedFitSchema>;
export type FleetRoster = z.infer<typeof fleetRosterSchema>;
export type PilotInfo = z.infer<typeof pilotInfoSchema>;
export type FleetShare = z.infer<typeof fleetShareSchema>;

export interface FleetShareEntry {
  characterId: number;
  share: FleetShare;
}

/** Identifies a posted fit across the fleet. */
export const fitKey = (ownerId: number, fitId: string) => `${ownerId}/${fitId}`;

/** Whether there is anything in a share worth sending. */
export const isEmptyShare = (share: FleetShare): boolean =>
  !share.pilot && !share.fits?.length && !share.roster;

/**
 * The part of a share one viewer may see, or `null` when that is nothing. This
 * is the only place the audience is decided: the server applies it before
 * answering, and a browser before sending to another one directly.
 */
export function shareVisibleTo(
  share: FleetShare,
  viewer: { isLeader: boolean },
): FleetShare | null {
  const { pilot, ...rest } = share;
  const visible: FleetShare =
    pilot && (pilot.audience === "fleet" || viewer.isLeader)
      ? { ...rest, pilot }
      : rest;
  return isEmptyShare(visible) ? null : visible;
}

/** A share as its sender may make it: only the boss can describe the fleet. */
export function withoutForgedRoster(
  share: FleetShare,
  sender: { isBoss: boolean },
): FleetShare {
  if (sender.isBoss || !share.roster) return share;
  const { roster: _roster, ...rest } = share;
  return rest;
}
