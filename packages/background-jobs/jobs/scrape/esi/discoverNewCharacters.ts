import { isAxiosError } from "axios";

import { getCharactersDetail } from "@jitaspace/esi-client";

import type { Character } from "../../../db";
import type { SDE_OWNED_CHARACTER_COLUMNS } from "../../../helpers/sdeOwnedColumns";
import { defineJob, NonRetriableError } from "../../../core";
import { prisma } from "../../../db";
import { createCorpAndItsRefRecords } from "../../../helpers/createCorpAndItsRefs.ts";
import { convertEsiCharacterToDomain } from "../../../helpers/mergeEntriesIntoCharactersTable";

/**
 * CCP's documented range for the characters being created now. The walk starts
 * after the highest stored ID in it, and IDs are handed out one after another:
 * a probe of 28,000 consecutive IDs (2026-12-13) found every one allocated, and
 * all of them characters, with no corporations or alliances in between.
 *
 * The top is the INT32 limit, which is also the most `characterId` can hold.
 */
export const NEW_CHARACTER_ID_MIN = 2_100_000_000;
export const NEW_CHARACTER_ID_MAX = 2_147_483_647;

/** ~2,000–2,500 characters are created a day, so ~10 per 5-minute run. */
const DEFAULT_MAX_PROBES_PER_RUN = 500;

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
  /** Not allocated yet: ESI answers 404 "Not Found". */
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
   * Start after this ID instead of after the highest stored one. Needed only
   * when the database holds no character in the range yet.
   */
  afterCharacterId?: number;
  /** At most this many IDs are requested in one run. */
  maxProbes?: number;
}

export const discoverNewCharacters = defineJob<DiscoverNewCharactersPayload>({
  id: "esi-discover-new-characters",
  name: "Discover new characters",
  description:
    "Walks character IDs upwards from the highest stored one and stores each new character, stopping at the first ID ESI does not know yet.",
  trigger: { type: "cron", cron: "TZ=UTC */5 * * * *" },
  singleton: true,
  retries: 0,
  maxDurationSeconds: 270,
  handler: async (ctx) => {
    const maxProbes = ctx.payload.maxProbes ?? DEFAULT_MAX_PROBES_PER_RUN;

    const highestStoredId =
      ctx.payload.afterCharacterId ??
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

    const pending: CharacterRow[] = [];
    const deletedIds: number[] = [];
    let added = 0;
    let probes = 0;
    let nextId = highestStoredId + 1;
    let reachedNewestCharacter = false;

    const flush = async () => {
      added += await saveCharacters(pending.splice(0));
    };

    try {
      while (probes < maxProbes && nextId <= NEW_CHARACTER_ID_MAX) {
        const probe = await probeCharacterId(nextId);
        probes++;
        if (probe.kind === "unallocated") {
          reachedNewestCharacter = true;
          break;
        }
        if (probe.kind === "character") pending.push(probe.character);
        else deletedIds.push(nextId);
        nextId++;
        if (pending.length >= SAVE_BATCH_SIZE) await flush();
      }
    } finally {
      // Keep what was found even when ESI fails part-way: the next run starts
      // after the highest stored ID, so nothing has to be fetched twice.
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
      startedAfter: highestStoredId,
      lastProbedId: reachedNewestCharacter ? nextId : nextId - 1,
      reachedNewestCharacter,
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
