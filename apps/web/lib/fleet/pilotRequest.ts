import { verifyEveSsoAccessToken } from "@jitaspace/auth-utils";

import type { FleetMembership } from "./membership";
import type { redis as KvRedis } from "~/lib/kv";
import { env } from "~/env";
import { forgetShare } from "./exchange";
import { readMembership } from "./membership";

/**
 * What the fleet routes have in common: the pilot is the one EVE signed the
 * access token for, and the fleet is the one ESI says that pilot is in. Neither
 * is ever taken from the request, and the token is not stored.
 */

const NO_STORE = { "Cache-Control": "private, no-store" };

export const answer = (body: unknown) =>
  Response.json(body, { headers: NO_STORE });
export const failure = (error: string, status: number) =>
  Response.json({ error }, { status, headers: NO_STORE });

export interface Pilot {
  characterId: number;
  token: string;
}

/** The pilot a bearer token belongs to, if EVE issued it to this app. */
export async function authenticatePilot(
  request: Request,
): Promise<Pilot | null> {
  const token = /^Bearer (\S+)$/.exec(
    request.headers.get("authorization") ?? "",
  )?.[1];
  // Without our client id any EVE application's token would pass.
  if (!token || !env.EVE_CLIENT_ID) return null;
  try {
    const payload = await verifyEveSsoAccessToken(token, {
      clientId: env.EVE_CLIENT_ID,
    });
    const characterId = Number(payload.sub.split(":")[2]);
    return Number.isSafeInteger(characterId) ? { characterId, token } : null;
  } catch {
    return null;
  }
}

/** A JSON body that fits `schema`, or the answer that refuses it. */
export async function readBody<T>(
  request: Request,
  schema: {
    safeParse: (
      body: unknown,
    ) => { success: true; data: T } | { success: false };
  },
  maxBytes: number,
): Promise<{ data: T } | { refusal: Response }> {
  const text = await request.text();
  if (Buffer.byteLength(text) > maxBytes) {
    return { refusal: failure("too-large", 413) };
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { refusal: failure("bad-request", 400) };
  }
  const parsed = schema.safeParse(body);
  return parsed.success
    ? { data: parsed.data }
    : { refusal: failure("bad-request", 400) };
}

/** The fleet a pilot is in, or the answer for one we cannot place in any. */
export async function readPilotFleet(
  redis: typeof KvRedis,
  pilot: Pilot,
): Promise<{ membership: FleetMembership } | { refusal: Response }> {
  let found: Awaited<ReturnType<typeof readMembership>>;
  try {
    found = await readMembership(redis, pilot.characterId, pilot.token);
  } catch {
    // Unknown is not "still in the fleet", so nothing is read or published.
    return { refusal: failure("fleet-unavailable", 502) };
  }
  if (found.previousFleetId !== undefined) {
    await forgetShare(redis, found.previousFleetId, pilot.characterId);
  }
  return found.membership
    ? { membership: found.membership }
    : { refusal: failure("not-in-a-fleet", 404) };
}
