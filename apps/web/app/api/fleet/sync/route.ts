import { syncFleet } from "~/lib/fleet/exchange";
import {
  answer,
  authenticatePilot,
  failure,
  readBody,
  readPilotFleet,
} from "~/lib/fleet/pilotRequest";
import {
  fleetSyncRequestSchema,
  MAX_FLEET_MESSAGE_BYTES,
} from "~/lib/fleet/protocol";

/**
 * The meeting point of a fleet's pages (see `~/lib/fleet/protocol`).
 *
 * Nothing in the request says who is asking or which fleet they are in (see
 * `~/lib/fleet/pilotRequest`), so a pilot can only read from and publish to the
 * fleet they are really in.
 *
 * What is shared lives in Redis for as long as the page keeps syncing and
 * `FLEET_SHARE_TTL_SECONDS` after. It is never written to the database.
 */
export async function POST(request: Request): Promise<Response> {
  const pilot = await authenticatePilot(request);
  if (!pilot) return failure("unauthorized", 401);
  const body = await readBody(
    request,
    fleetSyncRequestSchema,
    MAX_FLEET_MESSAGE_BYTES,
  );
  if ("refusal" in body) return body.refusal;

  // Imported here: the module connects to Redis as it loads.
  const { redis } = await import("~/lib/kv");
  const fleet = await readPilotFleet(redis, pilot);
  if ("refusal" in fleet) return fleet.refusal;

  return answer(
    await syncFleet(redis, pilot.characterId, fleet.membership, body.data),
  );
}
