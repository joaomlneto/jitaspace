import { getCharactersCharacterIdFleet } from "@jitaspace/esi-client";

import type { redis as KvRedis } from "~/lib/kv";

/** Where a pilot is, as ESI told the server, not as their browser claims. */
export interface FleetMembership {
  fleetId: number;
  bossId: number;
  isBoss: boolean;
  /** The boss, or the pilot in the fleet commander position. */
  isLeader: boolean;
}

interface MembershipRecord {
  checkedAt: number;
  /** `null` when ESI said the character is in no fleet. */
  membership: FleetMembership | null;
}

/** ESI caches the route for a minute, so asking sooner learns nothing. */
const FRESH_MS = 60 * 1000;
/**
 * The record outlives its freshness so the next check knows which fleet the
 * pilot was in, and their share there can be removed when they leave it.
 */
const RECORD_TTL_SECONDS = 10 * 60;

const membershipKey = (characterId: number) =>
  `fleet:membership:${characterId}`;

const statusOf = (error: unknown): unknown =>
  (error as { response?: { status?: unknown } } | null)?.response?.status;

async function askEsi(
  characterId: number,
  accessToken: string,
): Promise<FleetMembership | null> {
  try {
    const { data } = await getCharactersCharacterIdFleet(characterId, {
      Authorization: `Bearer ${accessToken}`,
    } as Record<string, string>);
    const isBoss = data.fleet_boss_id === characterId;
    return {
      fleetId: data.fleet_id,
      bossId: data.fleet_boss_id,
      isBoss,
      isLeader: isBoss || data.role === "fleet_commander",
    };
  } catch (error) {
    if (statusOf(error) === 404) return null;
    throw error;
  }
}

/**
 * The fleet a pilot is in. This is what decides which fleet's data a request
 * can touch, so it is read from ESI with the pilot's own token and never taken
 * from the request. `previousFleetId` is set when the pilot has just left one.
 */
export async function readMembership(
  redis: typeof KvRedis,
  characterId: number,
  accessToken: string,
): Promise<{ membership: FleetMembership | null; previousFleetId?: number }> {
  const key = membershipKey(characterId);
  const stored = await redis.get(key);
  const record = stored ? (JSON.parse(stored) as MembershipRecord) : null;
  if (record && Date.now() - record.checkedAt < FRESH_MS) {
    return { membership: record.membership };
  }

  const membership = await askEsi(characterId, accessToken);
  const next: MembershipRecord = { checkedAt: Date.now(), membership };
  await redis.set(key, JSON.stringify(next), {
    expiration: { type: "EX", value: RECORD_TTL_SECONDS },
  });
  const previousFleetId = record?.membership?.fleetId;
  return previousFleetId !== undefined &&
    previousFleetId !== membership?.fleetId
    ? { membership, previousFleetId }
    : { membership };
}
