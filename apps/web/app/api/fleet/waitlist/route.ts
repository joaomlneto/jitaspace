import {
  answer,
  authenticatePilot,
  failure,
  readBody,
  readPilotFleet,
} from "~/lib/fleet/pilotRequest";
import { leaderActionSchema, MAX_WAITLIST_BYTES } from "~/lib/fleet/waitlist";
import {
  closeWaitlist,
  findFleetWaitlist,
  leaderView,
  openWaitlist,
  removeEntries,
  reviewEntry,
  saveRecord,
  touchWaitlist,
} from "~/lib/fleet/waitlistStore";

/**
 * The leaders' side of a fleet's waitlist: `{ waitlist }` after the action, or
 * `null` when the fleet has none. The fleet is the one ESI says the token's
 * pilot leads, so no request can reach another fleet's waitlist.
 */
export async function POST(request: Request): Promise<Response> {
  const pilot = await authenticatePilot(request);
  if (!pilot) return failure("unauthorized", 401);
  const body = await readBody(request, leaderActionSchema, MAX_WAITLIST_BYTES);
  if ("refusal" in body) return body.refusal;
  const command = body.data;

  // Imported here: the module connects to Redis as it loads.
  const { redis } = await import("~/lib/kv");
  const fleet = await readPilotFleet(redis, pilot);
  if ("refusal" in fleet) return fleet.refusal;
  const { membership } = fleet;
  if (!membership.isLeader) return failure("not-a-leader", 403);

  const found =
    command.action === "open"
      ? await openWaitlist(redis, membership, command.message)
      : await findFleetWaitlist(redis, membership.fleetId);
  if (!found) return answer({ waitlist: null });
  // The boss can hand the fleet over while its waitlist is open.
  const isHandedOver = found.bossId !== membership.bossId;
  let waitlist = { ...found, bossId: membership.bossId };
  if (isHandedOver) await saveRecord(redis, waitlist);

  switch (command.action) {
    case "read":
      if (membership.isBoss) {
        await removeEntries(redis, waitlist.code, command.inFleet ?? []);
      }
      break;
    case "update":
      waitlist = {
        ...waitlist,
        isOpen: command.isOpen ?? waitlist.isOpen,
        message: command.message ?? waitlist.message,
      };
      await saveRecord(redis, waitlist);
      break;
    case "review": {
      const { characterId, revision, status, reason } = command;
      const review = { revision, status, reason };
      if (!(await reviewEntry(redis, waitlist.code, characterId, review))) {
        return failure("changed", 409);
      }
      break;
    }
    case "remove":
      await removeEntries(redis, waitlist.code, [command.characterId]);
      break;
    case "close":
      await closeWaitlist(redis, waitlist);
      return answer({ waitlist: null });
    case "open":
      break;
  }

  await touchWaitlist(redis, waitlist);
  return answer({ waitlist: await leaderView(redis, waitlist) });
}
