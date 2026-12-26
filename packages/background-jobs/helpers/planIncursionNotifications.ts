/**
 * Which of a poll's incursion changes the `incursion` Discord event posts.
 * Pure, like `planIncursionUpdates`, so it can be unit-tested directly.
 *
 * Posted: a spawn, a state change (established → mobilizing → withdrawing),
 * the boss appearing or leaving, an end, and a resume (it had been posted as
 * ended). That is a handful of posts per incursion over its life. Not posted:
 * influence, which moves on most polls, and infested systems or the staging
 * system changing, which say little to someone deciding whether to fly.
 */
import type { IncursionChange } from "@jitaspace/discord";

import type { IncursionUpdatePlan } from "./planIncursionUpdates.ts";

export interface IncursionNotification {
  incursionId: number;
  change: IncursionChange;
}

export function planIncursionNotifications({
  plan,
  createdIncursionIds,
  observedFromStart,
  constellationOf,
}: {
  plan: IncursionUpdatePlan;
  /** The rows written for `plan.created`, in the same order. */
  createdIncursionIds: number[];
  /**
   * `isObservedFromStart` for this poll. False on the first poll, or the
   * first after a gap, when a newly listed incursion may have spawned unseen
   * days ago: it is then not announced as a spawn.
   */
  observedFromStart: boolean;
  /** The constellation of a tracked row, for the ended ones. */
  constellationOf: (incursionId: number) => number | undefined;
}): IncursionNotification[] {
  const notifications: IncursionNotification[] = [];

  if (observedFromStart) {
    for (const incursionId of createdIncursionIds) {
      notifications.push({ incursionId, change: { kind: "spawned" } });
    }
  }

  for (const match of plan.matched) {
    const change: Extract<IncursionChange, { kind: "updated" }> = {
      kind: "updated",
    };
    for (const event of match.events) {
      if (event.kind === "resumed") change.resumed = true;
      if (event.kind === "state_changed") {
        change.previousState = event.previousState;
      }
      if (event.kind === "boss_appeared") change.bossAppeared = true;
      if (event.kind === "boss_disappeared") change.bossDisappeared = true;
    }
    if (
      change.resumed ||
      change.previousState ||
      change.bossAppeared ||
      change.bossDisappeared
    ) {
      notifications.push({ incursionId: match.incursionId, change });
    }
  }

  // An extra active row for a constellation ESI still lists is ended only to
  // tidy up a duplicate: the incursion itself goes on.
  const listed = new Set(
    [...plan.created, ...plan.matched].map(
      ({ snapshot }) => snapshot.constellationId,
    ),
  );
  for (const { incursionId } of plan.ended) {
    const constellationId = constellationOf(incursionId);
    if (constellationId !== undefined && listed.has(constellationId)) continue;
    notifications.push({ incursionId, change: { kind: "ended" } });
  }

  return notifications;
}
