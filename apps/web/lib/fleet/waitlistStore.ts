import { randomBytes, randomUUID } from "node:crypto";

import type { FleetMembership } from "./membership";
import type {
  LeaderWaitlist,
  WaitlistApplication,
  WaitlistEntry,
  WaitlistSummary,
} from "./waitlist";
import type { redis as KvRedis } from "~/lib/kv";
import { MAX_WAITLIST_ENTRIES, WAITLIST_TTL_SECONDS } from "./waitlist";

type Redis = typeof KvRedis;

/**
 * A waitlist in Redis. What pilots write, what leaders write and who was last
 * seen when are separate hashes, one field per pilot, so nobody's write can
 * undo somebody else's. All of it expires together, `WAITLIST_TTL_SECONDS`
 * after a leader last looked.
 */
interface WaitlistRecord {
  code: string;
  fleetId: number;
  bossId: number;
  isOpen: boolean;
  message: string;
}
type StoredEntry = Omit<WaitlistEntry, "status" | "reason">;
interface StoredReview {
  revision: string;
  status: Exclude<WaitlistEntry["status"], "pending">;
  reason?: string;
}

const LEADER = "leader";
const fleetKey = (fleetId: number) => `fleet:${fleetId}:waitlist`;
const recordKey = (code: string) => `waitlist:${code}`;
const entriesKey = (code: string) => `waitlist:${code}:entries`;
const reviewsKey = (code: string) => `waitlist:${code}:reviews`;
const seenKey = (code: string) => `waitlist:${code}:seen`;

const keysOf = ({ code, fleetId }: WaitlistRecord) => [
  fleetKey(fleetId),
  recordKey(code),
  entriesKey(code),
  reviewsKey(code),
  seenKey(code),
];
const EXPIRES = { type: "EX", value: WAITLIST_TTL_SECONDS } as const;

export async function readRecord(
  redis: Redis,
  code: string,
): Promise<WaitlistRecord | null> {
  const raw = await redis.get(recordKey(code));
  return raw ? (JSON.parse(raw) as WaitlistRecord) : null;
}

export async function findFleetWaitlist(
  redis: Redis,
  fleetId: number,
): Promise<WaitlistRecord | null> {
  const code = await redis.get(fleetKey(fleetId));
  return code ? readRecord(redis, code) : null;
}

export async function saveRecord(
  redis: Redis,
  record: WaitlistRecord,
): Promise<void> {
  await redis.set(recordKey(record.code), JSON.stringify(record), {
    expiration: EXPIRES,
  });
}

/** Opens a fleet's waitlist, or returns the one it already has. */
export async function openWaitlist(
  redis: Redis,
  { fleetId, bossId }: FleetMembership,
  message: string,
): Promise<WaitlistRecord> {
  const existing = await findFleetWaitlist(redis, fleetId);
  if (existing) return existing;
  const code = randomBytes(9).toString("base64url");
  const record = { code, fleetId, bossId, isOpen: true, message };
  await saveRecord(redis, record);
  await redis.set(fleetKey(fleetId), code, { expiration: EXPIRES });
  return record;
}

export async function closeWaitlist(
  redis: Redis,
  record: WaitlistRecord,
): Promise<void> {
  await redis.del(keysOf(record));
}

const put = async (redis: Redis, key: string, field: string, value: string) => {
  await redis.hSet(key, field, value);
  await redis.expire(key, WAITLIST_TTL_SECONDS);
};

/** A leader is looking, which is what keeps a waitlist alive. */
export async function touchWaitlist(
  redis: Redis,
  record: WaitlistRecord,
): Promise<void> {
  await redis.hSet(seenKey(record.code), LEADER, String(Date.now()));
  for (const key of keysOf(record)) {
    await redis.expire(key, WAITLIST_TTL_SECONDS);
  }
}

function toEntry(entry: StoredEntry, rawReview?: string | null): WaitlistEntry {
  const review = rawReview ? (JSON.parse(rawReview) as StoredReview) : null;
  // A review of what the pilot applied with before says nothing about this.
  if (review?.revision !== entry.revision) {
    return { ...entry, status: "pending" };
  }
  return { ...entry, status: review.status, reason: review.reason };
}

export async function readEntry(
  redis: Redis,
  code: string,
  characterId: number,
): Promise<WaitlistEntry | null> {
  const field = String(characterId);
  const raw = await redis.hGet(entriesKey(code), field);
  if (!raw) return null;
  return toEntry(
    JSON.parse(raw) as StoredEntry,
    await redis.hGet(reviewsKey(code), field),
  );
}

/** Signs a pilot up, or changes what they signed up with; their wait goes on. */
export async function applyToWaitlist(
  redis: Redis,
  record: WaitlistRecord,
  characterId: number,
  application: WaitlistApplication,
): Promise<"closed" | "full" | null> {
  const { code } = record;
  const existing = await readEntry(redis, code, characterId);
  if (!existing) {
    if (!record.isOpen) return "closed";
    if ((await redis.hLen(entriesKey(code))) >= MAX_WAITLIST_ENTRIES) {
      return "full";
    }
  }
  const entry: StoredEntry = {
    ...application,
    joinedAt: existing?.joinedAt ?? Date.now(),
    revision: randomUUID(),
  };
  await put(
    redis,
    entriesKey(code),
    String(characterId),
    JSON.stringify(entry),
  );
  return null;
}

export async function markSeen(
  redis: Redis,
  code: string,
  characterId: number,
): Promise<void> {
  await put(redis, seenKey(code), String(characterId), String(Date.now()));
}

export async function removeEntries(
  redis: Redis,
  code: string,
  characterIds: number[],
): Promise<void> {
  if (characterIds.length === 0) return;
  const fields = characterIds.map(String);
  await redis.hDel(entriesKey(code), fields);
  await redis.hDel(reviewsKey(code), fields);
  await redis.hDel(seenKey(code), fields);
}

export async function reviewEntry(
  redis: Redis,
  code: string,
  characterId: number,
  review: StoredReview,
): Promise<boolean> {
  const entry = await readEntry(redis, code, characterId);
  if (entry?.revision !== review.revision) return false;
  await put(
    redis,
    reviewsKey(code),
    String(characterId),
    JSON.stringify(review),
  );
  return true;
}

/** Everything about a waitlist, for the fleet's leaders. Longest wait first. */
export async function leaderView(
  redis: Redis,
  { code, isOpen, message }: WaitlistRecord,
): Promise<LeaderWaitlist> {
  const [entries, reviews, seen] = await Promise.all([
    redis.hGetAll(entriesKey(code)),
    redis.hGetAll(reviewsKey(code)),
    redis.hGetAll(seenKey(code)),
  ]);
  return {
    code,
    isOpen,
    message,
    entries: Object.entries(entries)
      .map(([field, raw]) => {
        const entry = JSON.parse(raw) as StoredEntry;
        return {
          ...toEntry(entry, reviews[field]),
          characterId: Number(field),
          seenAt: Number(seen[field] ?? entry.joinedAt),
        };
      })
      .sort((a, b) => a.joinedAt - b.joinedAt),
  };
}

/** What anyone with the link may know. */
export async function summarize(
  redis: Redis,
  record: WaitlistRecord,
): Promise<WaitlistSummary> {
  const { entries } = await leaderView(redis, record);
  const waiting = entries.filter(({ status }) => status !== "rejected");
  const ships = new Map<number, number>();
  for (const { fit } of waiting) {
    ships.set(fit.shipTypeId, (ships.get(fit.shipTypeId) ?? 0) + 1);
  }
  return {
    bossId: record.bossId,
    isOpen: record.isOpen,
    message: record.message,
    leaderSeenAt: Number(await redis.hGet(seenKey(record.code), LEADER)),
    waiting: waiting.length,
    longestWaitSince: waiting[0]?.joinedAt,
    ships: [...ships]
      .map(([id, count]) => ({ id, count }))
      .sort((a, b) => b.count - a.count || a.id - b.id),
  };
}
