import { isAxiosError } from "axios";

import { getCharactersDetail } from "@jitaspace/esi-client";

import type { Character } from "../../../db";
import type { SDE_OWNED_CHARACTER_COLUMNS } from "../../../helpers/sdeOwnedColumns";
import { defineJob, NonRetriableError } from "../../../core";
import { prisma } from "../../../db";
import { createCorpAndItsRefRecords } from "../../../helpers/createCorpAndItsRefs.ts";
import { convertEsiCharacterToDomain } from "../../../helpers/mergeEntriesIntoCharactersTable";

/**
 * CCP's documented range for the characters being created now. IDs are handed
 * out one after another: a probe of 28,000 consecutive IDs (2026-12-13) found
 * every one allocated, and all of them characters, with no corporations or
 * alliances in between. An ID can still go unused, though: 2124935423 was
 * skipped during the unscheduled downtime of 2026-12-22.
 *
 * The top is the INT32 limit, which is also the most `characterId` can hold.
 */
export const NEW_CHARACTER_ID_MIN = 2_100_000_000;
export const NEW_CHARACTER_ID_MAX = 2_147_483_647;

/** ~2,000–2,500 characters are created a day, so ~10 per 5-minute run. */
const DEFAULT_MAX_PROBES_PER_RUN = 500;

/**
 * How far below the highest stored ID the walk starts, to pick up characters
 * that are missing there: another job may have stored a higher ID first, or ESI
 * may have shown a character later than the one after it. Only the missing IDs
 * are requested. 100 IDs is roughly an hour of new characters.
 */
const LOOK_BACK_IDS = 100;

/**
 * This many unallocated IDs in a row, above the highest stored one, mean that
 * the newest character has been reached; fewer may just be unused IDs. An idle
 * run requests at least this many, and each is a 404 that counts against ESI's limit of
 * 100 errors a minute, shared by all jobs.
 *
 * Don't switch these to `/corporationhistory`, which answers 200 with `[]`: ESI
 * caches it for a day, so an ID looked at before its character exists could
 * keep looking unallocated long after.
 */
const UNALLOCATED_IDS_BEFORE_STOP = 20;

/** Characters are written in batches this size, so a failed run keeps most of its progress. */
const SAVE_BATCH_SIZE = 100;

type CharacterRow = Omit<
  Character,
  "updatedAt" | "createdAt" | (typeof SDE_OWNED_CHARACTER_COLUMNS)[number]
>;

export type CharacterProbe =
  | { kind: "character"; character: CharacterRow }
  /** Allocated, but biomassed: ESI answers 404 "Character has been deleted!". */
  | { kind: "deleted" }
  /** Not allocated yet, or never used: ESI answers 404 "Not Found". */
  | { kind: "unallocated" };

/** Fetches one character, telling a deleted character apart from an ID nobody has yet. */
export const probeCharacterId = async (
  characterId: number,
): Promise<CharacterProbe> => {
  try {
    const { data } = await getCharactersDetail(characterId);
    return {
      kind: "character",
      character: convertEsiCharacterToDomain({ characterId, ...data }),
    };
  } catch (error) {
    if (
      isAxiosError<{ error?: string } | undefined>(error) &&
      error.response?.status === 404
    ) {
      return /deleted/i.test(error.response.data?.error ?? "")
        ? { kind: "deleted" }
        : { kind: "unallocated" };
    }
    throw error;
  }
};

/**
 * Inserts new characters, first making sure the corporations, bloodlines,
 * races and factions they point at exist. Rows that are already stored are
 * left alone: another job may have written one since this run read the
 * highest ID.
 */
const saveCharacters = async (characters: CharacterRow[]) => {
  if (characters.length === 0) return 0;
  await createCorpAndItsRefRecords({
    missingCorporationIds: new Set(characters.map((c) => c.corporationId)),
    missingBloodlineIds: new Set(characters.map((c) => c.bloodlineId)),
    missingRaceIds: new Set(characters.map((c) => c.raceId)),
    missingFactionIds: new Set(
      characters.flatMap((c) => (c.factionId == null ? [] : [c.factionId])),
    ),
  });
  const { count } = await prisma.character.createMany({
    data: characters,
    skipDuplicates: true,
  });
  return count;
};

export interface DiscoverNewCharactersPayload {
  /**
   * Start after this ID instead of after the highest stored one, without
   * looking back. Needed only when the database holds no character in the range
   * yet.
   */
  afterCharacterId?: number;
  /** At most this many IDs are requested in one run. */
  maxProbes?: number;
}

export const discoverNewCharacters = defineJob<DiscoverNewCharactersPayload>({
  id: "esi-discover-new-characters",
  name: "Discover new characters",
  description: `Walks character IDs upwards from ${LOOK_BACK_IDS} below the highest stored one and stores each character that is missing, stopping after ${UNALLOCATED_IDS_BEFORE_STOP} IDs in a row that ESI does not know.`,
  trigger: { type: "cron", cron: "TZ=UTC */5 * * * *" },
  singleton: true,
  retries: 0,
  maxDurationSeconds: 270,
  handler: async (ctx) => {
    const { afterCharacterId, maxProbes = DEFAULT_MAX_PROBES_PER_RUN } =
      ctx.payload;

    const highestStoredId =
      afterCharacterId ??
      (
        await prisma.character.aggregate({
          _max: { characterId: true },
          where: {
            characterId: {
              gte: NEW_CHARACTER_ID_MIN,
              lte: NEW_CHARACTER_ID_MAX,
            },
          },
        })
      )._max.characterId;

    if (highestStoredId == null) {
      throw new NonRetriableError(
        `No character with an ID in ${NEW_CHARACTER_ID_MIN}–${NEW_CHARACTER_ID_MAX} is stored. Run this job once with afterCharacterId set.`,
      );
    }

    const startAfter = afterCharacterId ?? highestStoredId - LOOK_BACK_IDS;
    const storedIds = new Set(
      (
        await prisma.character.findMany({
          select: { characterId: true },
          where: { characterId: { gt: startAfter, lte: highestStoredId } },
        })
      ).map((c) => c.characterId),
    );

    const pending: CharacterRow[] = [];
    const deletedIds: number[] = [];
    let added = 0;
    let probes = 0;
    let nextId = startAfter + 1;
    let unallocatedInARow = 0;

    const flush = async () => {
      added += await saveCharacters(pending.splice(0));
    };

    try {
      while (
        unallocatedInARow < UNALLOCATED_IDS_BEFORE_STOP &&
        probes < maxProbes &&
        nextId <= NEW_CHARACTER_ID_MAX
      ) {
        const characterId = nextId++;
        if (storedIds.has(characterId)) continue;

        const probe = await probeCharacterId(characterId);
        probes++;
        if (probe.kind === "unallocated") {
          // Below the highest stored ID, this says nothing about the newest one.
          if (characterId > highestStoredId) unallocatedInARow++;
          continue;
        }
        unallocatedInARow = 0;
        if (probe.kind === "character") pending.push(probe.character);
        else deletedIds.push(characterId);
        if (pending.length >= SAVE_BATCH_SIZE) await flush();
      }
    } finally {
      // Keep what was found even when ESI fails part-way: the next run skips
      // the stored IDs, so no character has to be fetched twice.
      await flush();
    }

    if (nextId > NEW_CHARACTER_ID_MAX) {
      ctx.logger.warn(
        `Reached the INT32 limit (${NEW_CHARACTER_ID_MAX}), the end of the character ID range. New characters must be getting IDs from elsewhere; this job needs updating.`,
      );
    }
    if (deletedIds.length > 0) {
      ctx.logger.info(
        `Skipped ${deletedIds.length} deleted character(s): ${deletedIds.join(", ")}`,
      );
    }

    return {
      startedAfter: startAfter,
      lastProbedId: nextId - 1,
      reachedNewestCharacter: unallocatedInARow >= UNALLOCATED_IDS_BEFORE_STOP,
      stats: {
        characters: {
          probed: probes,
          added,
          deleted: deletedIds.length,
        },
      },
    };
  },
});
