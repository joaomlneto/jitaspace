import type { SdeRecord } from "@jitaspace/sde-utils";

import { getRedis } from "../../../kv";

/** Redis key holding the SDE build the database was last ingested from. */
const SDE_INGEST_KEY = "sde:ingest";

/**
 * How long a run may be in flight before `watch-sde` assumes it died. Matches
 * `ingest-sde-all`'s `maxDurationSeconds`, so a run that outlives its own cap
 * (or whose process vanished without unwinding) stops suppressing retries.
 */
export const SDE_INGEST_STALE_AFTER_MS = 3600 * 1000;

export interface SdeIngestState {
  buildNumber: number;
  /**
   * The build's own publication date, straight from `_sde.yaml`
   * (`"2026-08-28T11:07:12Z"`), or null for a state written before this was
   * recorded. The build number identifies a build but says nothing about when
   * CCP shipped it, so anything wanting to show "SDE data as of ..." needs this.
   */
  releaseDate: string | null;
  /** Epoch ms when the ingest of `buildNumber` started. */
  startedAt: number;
  /** Epoch ms when it finished; null while in flight — or if that run died. */
  completedAt: number | null;
}

/**
 * Pull the build number out of a parsed `_sde.yaml`, which nests it under an
 * `sde` key. Throws rather than guessing: the build number is the ingest's
 * identity, and recording a wrong one would make `watch-sde` skip a real update.
 */
export function sdeBuildFromMetadata(metadata: SdeRecord): {
  buildNumber: number;
  releaseDate: string | null;
} {
  const sde = metadata.sde as
    | { buildNumber?: unknown; releaseDate?: unknown }
    | undefined;
  const buildNumber = sde?.buildNumber;

  if (typeof buildNumber !== "number" || !Number.isFinite(buildNumber)) {
    throw new TypeError("_sde.yaml carries no usable sde.buildNumber");
  }

  // Unlike the build number, a missing release date is not fatal: it is
  // descriptive, not the ingest's identity, so an archive without one still
  // ingests. `js-yaml` reads the unquoted timestamp as a Date, so normalise
  // whatever shape it comes back as to an ISO string.
  return { buildNumber, releaseDate: normaliseReleaseDate(sde?.releaseDate) };
}

/** `_sde.yaml`'s release date as an ISO string, or null if it has none. */
function normaliseReleaseDate(raw: unknown): string | null {
  if (raw instanceof Date) return raw.toISOString();
  if (typeof raw === "string" && raw !== "") return raw;
  return null;
}

/** Narrow a parsed Redis value to a usable state, or null if it's unreadable. */
function parseState(raw: string | null): SdeIngestState | null {
  if (raw === null) return null;

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }

  const { buildNumber, releaseDate, startedAt, completedAt } = (value ??
    {}) as Record<string, unknown>;
  if (typeof buildNumber !== "number" || typeof startedAt !== "number") {
    return null;
  }

  return {
    buildNumber,
    // Absent on states written before the field existed, which is why it is
    // nullable rather than a parse failure.
    releaseDate: typeof releaseDate === "string" ? releaseDate : null,
    startedAt,
    completedAt: typeof completedAt === "number" ? completedAt : null,
  };
}

/**
 * The SDE build the database holds, or null if nothing has been ingested — or
 * if the stored value is unreadable, which is treated the same way: re-ingesting
 * is idempotent, so "can't tell" should fall through to a fresh run.
 */
export async function loadedSdeBuild(): Promise<SdeIngestState | null> {
  const redis = await getRedis();
  return parseState(await redis.get(SDE_INGEST_KEY));
}

/** Claim the marker for `buildNumber`, clearing any previous completion. */
export async function recordSdeIngestStarted(build: {
  buildNumber: number;
  releaseDate?: string | null;
}): Promise<void> {
  const redis = await getRedis();
  await redis.set(
    SDE_INGEST_KEY,
    JSON.stringify({
      buildNumber: build.buildNumber,
      releaseDate: build.releaseDate ?? null,
      startedAt: Date.now(),
      completedAt: null,
    } satisfies SdeIngestState),
  );
}

/**
 * Mark the in-flight ingest finished. Scoped to `buildNumber` so a slow run that
 * a newer one has already superseded can't stamp the newer claim as complete.
 */
export async function recordSdeIngestCompleted(
  buildNumber: number,
): Promise<void> {
  const redis = await getRedis();
  const current = parseState(await redis.get(SDE_INGEST_KEY));
  if (current?.buildNumber !== buildNumber) return;

  await redis.set(
    SDE_INGEST_KEY,
    JSON.stringify({
      ...current,
      completedAt: Date.now(),
    } satisfies SdeIngestState),
  );
}

/**
 * Record that the tables do not fully hold their SDE build for now, for a write
 * that leaves references null until a later one sets them. If the returned
 * function, which undoes this, is never called, `watch-sde` runs the full ingest
 * again once the claim goes stale. Does nothing while a full ingest is running or
 * already due, since that one completes the rows.
 */
export async function recordSdeIncomplete(): Promise<() => Promise<void>> {
  const redis = await getRedis();
  const completed = await loadedSdeBuild();
  if (completed?.completedAt == null) {
    return () => Promise.resolve();
  }
  const claim = { ...completed, startedAt: Date.now(), completedAt: null };
  await redis.set(SDE_INGEST_KEY, JSON.stringify(claim));
  return async () => {
    const current = await loadedSdeBuild();
    // A full ingest that started since then has its own claim.
    if (
      current?.buildNumber === claim.buildNumber &&
      current.startedAt === claim.startedAt
    ) {
      await redis.set(SDE_INGEST_KEY, JSON.stringify(completed));
    }
  };
}

/**
 * Whether `state` already accounts for `buildNumber` — either the ingest
 * finished, or one is still plausibly in flight. A claim left un-completed for
 * longer than {@link SDE_INGEST_STALE_AFTER_MS} is treated as dead so the next
 * poll retries it.
 */
export function coversSdeBuild(
  state: SdeIngestState | null,
  buildNumber: number,
): boolean {
  if (state?.buildNumber !== buildNumber) return false;
  if (state.completedAt !== null) return true;
  return Date.now() - state.startedAt < SDE_INGEST_STALE_AFTER_MS;
}
