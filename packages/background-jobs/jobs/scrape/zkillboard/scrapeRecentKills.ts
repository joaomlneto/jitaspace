import { isAxiosError } from "axios";

import type {
  EphemeralKillmail,
  KillmailVictim,
} from "@jitaspace/zkillboard-client";
import {
  getEphemeralKillmail,
  getEphemeralSequence,
} from "@jitaspace/zkillboard-client";

import type { JobContext } from "../../../core";
import type { Prisma } from "../../../db";
import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { postUpdateCard } from "../../../discord";
import { createCorpAndItsRefRecords } from "../../../helpers/createCorpAndItsRefs.ts";
import { getRedis } from "../../../kv";

/** The next sequence to fetch. */
const CURSOR_KEY = "zkillboard:r2z2:next-sequence";
/** While this exists, runs end without sending a request. */
const PAUSED_KEY = "zkillboard:r2z2:paused";
/** While this exists, the job does not read `sequence.json` again. */
const HEAD_CHECKED_KEY = "zkillboard:r2z2:head-checked";
/** `"<startCursor>:<count>"` — consecutive failed attempts at the same batch. */
const BATCH_FAILURE_KEY = "zkillboard:r2z2:batch-failures";
/** Ranges the job gave up on, newest first, so nothing vanishes unrecorded. */
const SKIPPED_RANGES_KEY = "zkillboard:r2z2:skipped-ranges";

/** Killmails stored per transaction. */
const BATCH_SIZE = 100;
/** No new batch starts after this, so a run ends before the next one is due. */
const RUN_BUDGET_MS = 45_000;
/** 10 requests per second, the documented pace; the limit is 15 per IP. */
const REQUEST_INTERVAL_MS = 100;
const REQUEST_TIMEOUT_MS = 15_000;
/**
 * Pause after reaching the end of the feed. zKillboard asks for at least 6
 * seconds. Longer than that, so runs that queued up behind a slow one end
 * without a request each, but short enough to be over by the next minute.
 */
const END_OF_FEED_PAUSE_SECONDS = 30;
/** Pause after a block that does not say how long it lasts. */
const BLOCKED_PAUSE_SECONDS = 15 * 60;
/** Polling `sequence.json` more often than every few minutes risks a block. */
const HEAD_CHECK_INTERVAL_SECONDS = 10 * 60;
/** Failed attempts at a batch before its killmails are tried one by one. */
const MAX_BATCH_FAILURES = 3;
/** Cap on the skipped-range list so it cannot grow without bound. */
const MAX_SKIPPED_RANGES_KEPT = 200;

type Redis = Awaited<ReturnType<typeof getRedis>>;

/** zKillboard is refusing our requests: stop, and leave it alone for a while. */
class FeedBlockedError extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super(`R2Z2 blocked our requests; pausing for ${retryAfterSeconds}s`);
  }
}

const delay = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

const parseRetryAfterSeconds = (value: unknown): number => {
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0
    ? Math.ceil(seconds)
    : BLOCKED_PAUSE_SECONDS;
};

/** Send one paced request; `null` when the file does not exist. */
const request = async <T>(
  send: () => Promise<{ data: T }>,
): Promise<T | null> => {
  try {
    return (await send()).data;
  } catch (error) {
    if (isAxiosError(error)) {
      const status = error.response?.status;
      if (status === 404) return null;
      if (status === 429 || status === 403) {
        throw new FeedBlockedError(
          parseRetryAfterSeconds(error.response?.headers["retry-after"]),
        );
      }
    }
    throw error;
  } finally {
    await delay(REQUEST_INTERVAL_MS);
  }
};

const fetchKillmail = (sequence: number) =>
  request(() =>
    getEphemeralKillmail(sequence, { timeout: REQUEST_TIMEOUT_MS }),
  );

/** A sequence near the head of the feed; up to 50 killmails behind it. */
const fetchHeadSequence = async (): Promise<number> => {
  const head = await request(() =>
    getEphemeralSequence({ timeout: REQUEST_TIMEOUT_MS }),
  );
  if (typeof head?.sequence !== "number") {
    throw new TypeError("R2Z2 sequence.json has no sequence");
  }
  return head.sequence;
};

const flattenVictimItems = (items: KillmailVictim["items"]) => {
  type Item = NonNullable<KillmailVictim["items"]>[number];

  const flattened: { item: Item; parentIndex: number | null }[] = [];

  const visit = (entries: Item[], parentIndex: number | null) => {
    for (const entry of entries) {
      const index = flattened.length;
      flattened.push({ item: entry, parentIndex });
      if (entry.items && entry.items.length > 0) {
        visit(entry.items, index);
      }
    }
  };

  if (items && items.length > 0) {
    visit(items, null);
  }

  return flattened;
};

/**
 * Note a range the job moved past without ingesting.
 *
 * Skipping is always a last resort — the feed aged out from under us, or a
 * batch failed often enough to be quarantined — but it has to be recoverable
 * and visible rather than silent, so every skip lands in a capped Redis list
 * that a backfill can replay from.
 */
const recordSkippedRange = async (
  redis: Redis,
  from: number,
  toExclusive: number,
  reason: string,
) => {
  if (toExclusive <= from) return;
  await redis.lPush(
    SKIPPED_RANGES_KEY,
    JSON.stringify({
      from: from.toString(),
      to: (toExclusive - 1).toString(),
      count: (toExclusive - from).toString(),
      reason,
    }),
  );
  await redis.lTrim(SKIPPED_RANGES_KEY, 0, MAX_SKIPPED_RANGES_KEPT - 1);
};

/**
 * Record a failed attempt at the batch starting at `startCursor` and return how
 * many consecutive attempts that batch has now cost.
 *
 * The count is keyed on the batch's own start sequence, so moving on resets it:
 * three unrelated failures at three different cursors are three first attempts,
 * not one batch about to be quarantined.
 */
const countBatchFailure = async (
  redis: Redis,
  startCursor: number,
): Promise<number> => {
  const stored = await redis.get(BATCH_FAILURE_KEY);
  const [storedCursor, storedCount] = stored?.split(":") ?? [];
  const previous =
    storedCursor === startCursor.toString()
      ? Number.parseInt(storedCount ?? "0", 10)
      : 0;
  const failures = (Number.isFinite(previous) ? previous : 0) + 1;
  await redis.set(BATCH_FAILURE_KEY, `${startCursor}:${failures}`);
  return failures;
};

interface KillmailRows {
  killmailRows: Prisma.KillmailCreateManyInput[];
  victimRows: Prisma.KillmailVictimCreateManyInput[];
  attackerRows: Prisma.KillmailAttackerCreateManyInput[];
  itemRows: Prisma.KillmailVictimItemsCreateManyInput[];
  missingAllianceIds: Set<number>;
  missingCharacterIds: Set<number>;
  missingCorporationIds: Set<number>;
  missingFactionIds: Set<number>;
  missingWarIds: Set<number>;
}

/** Build the killmail/victim/attacker/item rows + referenced-id sets from feed killmails. */
const buildKillmailRows = (packages: EphemeralKillmail[]): KillmailRows => {
  const missingAllianceIds = new Set<number>();
  const missingCharacterIds = new Set<number>();
  const missingCorporationIds = new Set<number>();
  const missingFactionIds = new Set<number>();
  const missingWarIds = new Set<number>();

  const killmailRows: Prisma.KillmailCreateManyInput[] = [];
  const victimRows: Prisma.KillmailVictimCreateManyInput[] = [];
  const attackerRows: Prisma.KillmailAttackerCreateManyInput[] = [];
  const itemRows: Prisma.KillmailVictimItemsCreateManyInput[] = [];

  const add = (set: Set<number>, value?: number) => {
    if (value != null) set.add(value);
  };

  for (const entry of packages) {
    const killmail = entry.esi;
    const killmailId = BigInt(killmail.killmail_id);
    const warId = killmail.war_id ?? null;

    if (warId !== null) missingWarIds.add(warId);

    killmailRows.push({
      killmailId,
      hash: entry.hash,
      killmailTime: new Date(killmail.killmail_time),
      solarSystemId: killmail.solar_system_id,
      moonId: killmail.moon_id ?? null,
      warId,
      metadataLoaded: true,
    });

    const victim = killmail.victim;
    victimRows.push({
      killmailId,
      characterId: victim.character_id ?? null,
      corporationId: victim.corporation_id ?? null,
      allianceId: victim.alliance_id ?? null,
      factionId: victim.faction_id ?? null,
      shipTypeId: victim.ship_type_id,
      damageTaken: victim.damage_taken,
      positionX: victim.position?.x ?? null,
      positionY: victim.position?.y ?? null,
      positionZ: victim.position?.z ?? null,
    });

    flattenVictimItems(victim.items).forEach(
      ({ item, parentIndex }, itemIndex) => {
        itemRows.push({
          killmailId,
          itemIndex,
          parentItemIndex: parentIndex,
          flag: item.flag,
          typeId: item.item_type_id,
          quantityDestroyed: item.quantity_destroyed ?? null,
          quantityDropped: item.quantity_dropped ?? null,
          singleton: BigInt(item.singleton),
        });
      },
    );

    killmail.attackers.forEach((attacker, attackerIndex) => {
      attackerRows.push({
        killmailId,
        attackerIndex,
        characterId: attacker.character_id ?? null,
        corporationId: attacker.corporation_id ?? null,
        allianceId: attacker.alliance_id ?? null,
        factionId: attacker.faction_id ?? null,
        shipTypeId: attacker.ship_type_id ?? null,
        weaponTypeId: attacker.weapon_type_id ?? null,
        damageDone: attacker.damage_done,
        finalBlow: attacker.final_blow,
        securityStatus: attacker.security_status,
      });
      add(missingAllianceIds, attacker.alliance_id);
      add(missingCharacterIds, attacker.character_id);
      add(missingCorporationIds, attacker.corporation_id);
      add(missingFactionIds, attacker.faction_id);
    });

    add(missingAllianceIds, victim.alliance_id);
    add(missingCharacterIds, victim.character_id);
    add(missingCorporationIds, victim.corporation_id);
    add(missingFactionIds, victim.faction_id);
  }

  return {
    killmailRows,
    victimRows,
    attackerRows,
    itemRows,
    missingAllianceIds,
    missingCharacterIds,
    missingCorporationIds,
    missingFactionIds,
    missingWarIds,
  };
};

/** Every SDE-owned id a batch references, grouped by the table that owns it. */
const collectReferencedIds = (rows: KillmailRows) => {
  const typeIds = new Set<number>();
  const solarSystemIds = new Set<number>();
  const moonIds = new Set<number>();

  for (const killmail of rows.killmailRows) {
    solarSystemIds.add(killmail.solarSystemId);
    if (killmail.moonId != null) moonIds.add(killmail.moonId);
  }
  for (const victim of rows.victimRows) typeIds.add(victim.shipTypeId);
  for (const item of rows.itemRows) typeIds.add(item.typeId);
  for (const attacker of rows.attackerRows) {
    if (attacker.shipTypeId != null) typeIds.add(attacker.shipTypeId);
    if (attacker.weaponTypeId != null) typeIds.add(attacker.weaponTypeId);
  }

  return { typeIds, solarSystemIds, moonIds };
};

/** Which of those ids the database actually holds. */
const findKnownIds = async ({
  typeIds,
  solarSystemIds,
  moonIds,
}: ReturnType<typeof collectReferencedIds>) => {
  const [types, solarSystems, moons] = await Promise.all([
    typeIds.size > 0
      ? prisma.type.findMany({
          select: { typeId: true },
          where: { typeId: { in: [...typeIds] } },
        })
      : [],
    solarSystemIds.size > 0
      ? prisma.solarSystem.findMany({
          select: { solarSystemId: true },
          where: { solarSystemId: { in: [...solarSystemIds] } },
        })
      : [],
    moonIds.size > 0
      ? prisma.moon.findMany({
          select: { moonId: true },
          where: { moonId: { in: [...moonIds] } },
        })
      : [],
  ]);

  return {
    knownTypeIds: new Set(types.map((type) => type.typeId)),
    knownSolarSystemIds: new Set(
      solarSystems.map((system) => system.solarSystemId),
    ),
    knownMoonIds: new Set(moons.map((moon) => moon.moonId)),
  };
};

/**
 * Killmails naming a required row the database lacks, so they cannot be stored
 * at all.
 *
 * Keyed on the string form: `killmailId` is typed `bigint | number`, and 1n and
 * 1 are different Set members.
 */
const findUnstorableKillmailIds = (
  rows: KillmailRows,
  knownTypeIds: ReadonlySet<number>,
  knownSolarSystemIds: ReadonlySet<number>,
) => {
  const unstorable = new Set<string>();

  for (const killmail of rows.killmailRows) {
    if (!knownSolarSystemIds.has(killmail.solarSystemId)) {
      unstorable.add(killmail.killmailId.toString());
    }
  }
  for (const victim of rows.victimRows) {
    if (!knownTypeIds.has(victim.shipTypeId)) {
      unstorable.add(victim.killmailId.toString());
    }
  }
  for (const item of rows.itemRows) {
    if (!knownTypeIds.has(item.typeId)) {
      unstorable.add(item.killmailId.toString());
    }
  }

  return unstorable;
};

/**
 * Drop references the database cannot satisfy, so the insert cannot trip a
 * foreign key.
 *
 * `createCorpAndItsRefRecords` resolves the entities it is able to create on
 * demand, but Type, SolarSystem and Moon are written only by the SDE ingest. A
 * killmail that names something the SDE has not delivered yet — a module first
 * seen on patch day, most likely — would otherwise fail the whole batch on a
 * constraint, which is exactly the failure the cursor used to wedge on.
 *
 * A missing *required* reference (solar system, victim ship, item type) means
 * the killmail cannot be stored at all, so it is dropped and reported. Missing
 * *optional* ones (moon, attacker ship, attacker weapon) are nulled instead —
 * ESI leaves those out routinely, so a null is a shape the readers already
 * expect, and keeping the kill beats discarding it over an unknown weapon.
 */
const dropUnresolvableReferences = async (
  rows: KillmailRows,
): Promise<{ rows: KillmailRows; droppedKillmailIds: string[] }> => {
  const { knownTypeIds, knownSolarSystemIds, knownMoonIds } =
    await findKnownIds(collectReferencedIds(rows));

  const dropped = findUnstorableKillmailIds(
    rows,
    knownTypeIds,
    knownSolarSystemIds,
  );

  const kept = <T extends { killmailId: bigint | number }>(list: T[]) =>
    list.filter((row) => !dropped.has(row.killmailId.toString()));

  const knownTypeOrNull = (typeId: number | null | undefined) =>
    typeId != null && knownTypeIds.has(typeId) ? typeId : null;

  return {
    rows: {
      ...rows,
      killmailRows: kept(rows.killmailRows).map((killmail) => ({
        ...killmail,
        moonId:
          killmail.moonId != null && knownMoonIds.has(killmail.moonId)
            ? killmail.moonId
            : null,
      })),
      victimRows: kept(rows.victimRows),
      attackerRows: kept(rows.attackerRows).map((attacker) => ({
        ...attacker,
        shipTypeId: knownTypeOrNull(attacker.shipTypeId),
        weaponTypeId: knownTypeOrNull(attacker.weaponTypeId),
      })),
      itemRows: kept(rows.itemRows),
    },
    droppedKillmailIds: [...dropped],
  };
};

/** Store killmails and everything they refer to. Safe to repeat. */
const storeKillmails = async (
  ctx: JobContext,
  killmails: EphemeralKillmail[],
): Promise<number> => {
  const built = buildKillmailRows(killmails);

  await ctx.run("Ensure related entities exist", async () => {
    await createCorpAndItsRefRecords({
      missingAllianceIds: built.missingAllianceIds,
      missingCharacterIds: built.missingCharacterIds,
      missingCorporationIds: built.missingCorporationIds,
      missingFactionIds: built.missingFactionIds,
      missingWarIds: built.missingWarIds,
    });
  });

  const { rows, droppedKillmailIds } = await ctx.run(
    "Drop unresolvable references",
    async () => dropUnresolvableReferences(built),
  );
  if (droppedKillmailIds.length > 0) {
    ctx.logger.warn(
      "Skipped killmails referencing rows the SDE has not delivered yet.",
      { killmailIds: droppedKillmailIds },
    );
  }

  await ctx.run("Insert killmail records", async () => {
    // One transaction, so a failure cannot leave a killmail without its victim,
    // attackers or items: `skipDuplicates` would then take it for complete.
    await prisma.$transaction([
      prisma.killmail.createMany({
        data: rows.killmailRows,
        skipDuplicates: true,
      }),
      prisma.killmailVictim.createMany({
        data: rows.victimRows,
        skipDuplicates: true,
      }),
      prisma.killmailAttacker.createMany({
        data: rows.attackerRows,
        skipDuplicates: true,
      }),
      prisma.killmailVictimItems.createMany({
        data: rows.itemRows,
        skipDuplicates: true,
      }),
    ]);
  });

  return rows.killmailRows.length;
};

/** Store killmails separately, to tell the ones that fail from the rest. */
const storeOneByOne = async (
  ctx: JobContext,
  killmails: EphemeralKillmail[],
) => {
  let stored = 0;
  const failed: { sequence: number; error: string }[] = [];
  for (const killmail of killmails) {
    try {
      stored += await storeKillmails(ctx, [killmail]);
    } catch (error) {
      failed.push({
        sequence: killmail.sequence_id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return { stored, failed };
};

/**
 * Store a batch without letting one bad killmail hold up the feed.
 *
 * A failing batch throws, which leaves the cursor in place for the next run.
 * After a few attempts its killmails are stored one by one, and those that
 * still fail are recorded and passed over. If all of them fail, the cause is
 * not a killmail but something like the database being down, so nothing is
 * skipped however long it lasts.
 */
const storeBatch = async (
  ctx: JobContext,
  redis: Redis,
  startCursor: number,
  killmails: EphemeralKillmail[],
): Promise<number> => {
  try {
    const stored = await storeKillmails(ctx, killmails);
    await redis.del(BATCH_FAILURE_KEY);
    return stored;
  } catch (batchError) {
    const failures = await countBatchFailure(redis, startCursor);
    if (failures < MAX_BATCH_FAILURES) throw batchError;

    const { stored, failed } = await storeOneByOne(ctx, killmails);
    if (failed.length === killmails.length) throw batchError;

    for (const { sequence, error } of failed) {
      await recordSkippedRange(redis, sequence, sequence + 1, error);
    }
    await redis.del(BATCH_FAILURE_KEY);
    if (failed.length > 0) {
      ctx.logger.error("Skipped killmails that could not be stored.", {
        failed,
      });
      await postUpdateCard({
        status: "failed",
        summary: `Skipped ${failed.length} killmails that could not be stored: ${failed[0]?.error}`,
        range: failed.map(({ sequence }) => sequence).join(", "),
      });
    }
    return stored;
  }
};

/** Fetch up to a batch of killmails, stopping early at the first 404. */
const fetchBatch = async (ctx: JobContext, startCursor: number) => {
  const killmails: EphemeralKillmail[] = [];
  let cursor = startCursor;

  while (cursor < startCursor + BATCH_SIZE) {
    // Typed as complete, but it comes from a third party.
    const killmail: Partial<EphemeralKillmail> | null =
      await fetchKillmail(cursor);
    if (!killmail) return { killmails, cursor, reachedEnd: true };

    if (killmail.esi && killmail.hash) {
      killmails.push(killmail as EphemeralKillmail);
    } else {
      ctx.logger.warn("Skipping invalid killmail payload from R2Z2.", {
        sequence: cursor,
      });
    }
    cursor += 1;
  }

  return { killmails, cursor, reachedEnd: false };
};

/**
 * Tell the end of the feed from a file that is gone, given that `cursor` is a
 * 404. Files expire after about a day, so a job that was off for longer finds
 * its next one missing and would wait for it forever.
 *
 * Returns the oldest file available after the gap, or `null` at the end of the
 * feed. Files expire in order, so a binary search finds it in a few requests.
 */
const findCursorPastGap = async (
  ctx: JobContext,
  redis: Redis,
  cursor: number,
): Promise<number | null> => {
  const claimed = await redis.set(HEAD_CHECKED_KEY, "1", {
    condition: "NX",
    expiration: { type: "EX", value: HEAD_CHECK_INTERVAL_SECONDS },
  });
  if (claimed !== "OK") return null;

  const head = await fetchHeadSequence();
  if (head <= cursor) return null;

  let missing = cursor;
  let available = head;
  while (available - missing > 1) {
    const middle = Math.floor((missing + available) / 2);
    if (await fetchKillmail(middle)) available = middle;
    else missing = middle;
  }

  await recordSkippedRange(redis, cursor, available, "missing from the feed");
  ctx.logger.warn(
    "Killmails are missing from the R2Z2 feed; moved past them.",
    {
      from: cursor,
      to: available - 1,
    },
  );
  await postUpdateCard({
    status: "failed",
    summary: "Killmails are missing from the feed; moved past them.",
    range: `${cursor}-${available - 1}`,
  });
  return available;
};

/** Load the stored cursor, starting near the head of the feed the first time. */
const loadCursor = async (redis: Redis): Promise<number> => {
  const stored = await redis.get(CURSOR_KEY);
  if (stored) return Number(stored);

  const head = await fetchHeadSequence();
  await redis.set(CURSOR_KEY, head.toString());
  return head;
};

const pause = (redis: Redis, seconds: number) =>
  redis.set(PAUSED_KEY, "1", { expiration: { type: "EX", value: seconds } });

export type ScrapeRecentKillsEventPayload = Record<string, never>;

/**
 * Keeps the killmail tables up to date with zKillboard's live feed.
 *
 * Each run continues from the stored cursor to the end of the feed, following
 * https://zkillboard.com/api/docs/ — breaking its rules gets the IP blocked.
 */
export const scrapeZkillboardRecentKills =
  defineJob<ScrapeRecentKillsEventPayload>({
    id: "scrape-zkillboard-recent-kills",
    name: "Scrape Killmails from R2Z2",
    trigger: { type: "cron", cron: "TZ=UTC * * * * *" },
    singleton: true,
    retries: 0,
    description: "Follow zKillboard's R2Z2 live feed and ingest killmails.",
    handler: async (ctx) => {
      const redis = await getRedis();
      if (await redis.get(PAUSED_KEY)) return { processed: 0, paused: true };

      const deadline = Date.now() + RUN_BUDGET_MS;
      let processed = 0;

      try {
        let cursor = await loadCursor(redis);

        while (Date.now() < deadline) {
          const batch = await fetchBatch(ctx, cursor);
          const madeProgress = batch.cursor > cursor;

          if (batch.killmails.length > 0) {
            processed += await storeBatch(ctx, redis, cursor, batch.killmails);
          }
          cursor = batch.cursor;
          await redis.set(CURSOR_KEY, cursor.toString());

          if (!batch.reachedEnd) continue;

          const pastGap = madeProgress
            ? null
            : await findCursorPastGap(ctx, redis, cursor);
          if (pastGap === null) {
            await pause(redis, END_OF_FEED_PAUSE_SECONDS);
            break;
          }
          cursor = pastGap;
          await redis.set(CURSOR_KEY, cursor.toString());
        }

        return { processed, nextSequence: cursor };
      } catch (error) {
        if (!(error instanceof FeedBlockedError)) throw error;

        await pause(redis, error.retryAfterSeconds);
        ctx.logger.warn(error.message);
        await postUpdateCard({
          status: "rate_limited",
          summary: error.message,
          throttledUntil: new Date(
            Date.now() + error.retryAfterSeconds * 1000,
          ).toISOString(),
        });
        return { processed, paused: true };
      }
    },
  });
