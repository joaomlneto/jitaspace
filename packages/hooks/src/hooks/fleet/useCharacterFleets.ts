"use client";

import type { UseQueryResult } from "@tanstack/react-query";
import { useMemo } from "react";
import { useQueries } from "@tanstack/react-query";

import type {
  GetCharactersCharacterIdFleetQueryResponse,
  ResponseConfig,
  ResponseErrorConfig,
} from "@jitaspace/esi-client";
import { getCharactersCharacterIdFleetQueryOptions } from "@jitaspace/esi-client";

import { useAuthStoreHasHydrated, useEsiSubjects } from "../auth";
import { CHARACTER_FLEET_REFETCH_INTERVAL_MS, FLEET_SCOPE } from "./constants";

/** A character's place in the fleet it is in. */
export type CharacterFleet = GetCharactersCharacterIdFleetQueryResponse;

export interface CharacterFleetMembership {
  characterId: number;
  fleet: CharacterFleet;
}

export interface CharacterFleets {
  /** The characters that are in a fleet, with their place in it. */
  memberships: CharacterFleetMembership[];
  /** The characters whose fleet was asked for. */
  characterIds: number[];
  /** Characters whose fleet could not be read. Not being in one is not an error. */
  errors: { characterId: number; error: ResponseErrorConfig<Error> }[];
  /** True until every character's first answer is in. */
  isPending: boolean;
}

type FleetResult = UseQueryResult<
  ResponseConfig<CharacterFleet>,
  ResponseErrorConfig<Error>
>;

/** ESI answers 404 for a character that is not in a fleet. */
const isNotInFleet = (error: ResponseErrorConfig<Error> | null) =>
  error?.response?.status === 404;

/** Module-level, so React Query only re-runs it when a result changes. */
const combineFleets = (results: FleetResult[]) =>
  results.map((result) => ({
    // A character that leaves its fleet gets a 404 on the next read, and React
    // Query keeps the last answer beside that error. Showing it would leave
    // the pilot in a fleet they have left.
    fleet: isNotInFleet(result.error) ? undefined : result.data?.data,
    error:
      result.error && !isNotInFleet(result.error) && !result.data
        ? result.error
        : null,
    isPending: result.isPending && result.errorUpdateCount === 0,
  }));

const SCOPES = [FLEET_SCOPE];

/**
 * The fleet each logged-in character is in, re-read every minute (as often as
 * ESI updates it) so joining or leaving one shows up without a reload.
 */
export function useCharacterFleets(): CharacterFleets {
  const hasHydrated = useAuthStoreHasHydrated();
  const subjects = useEsiSubjects({ kind: "character", scopes: SCOPES });

  const queries = useMemo(
    () =>
      subjects.map((subject) => ({
        ...getCharactersCharacterIdFleetQueryOptions(
          subject.id,
          subject.authHeaders,
        ),
        refetchInterval: CHARACTER_FLEET_REFETCH_INTERVAL_MS,
        // EVE is usually in front of the browser.
        refetchIntervalInBackground: true,
      })),
    [subjects],
  );
  const results = useQueries({ queries, combine: combineFleets });

  return useMemo(
    () => ({
      memberships: subjects.flatMap((subject, index) => {
        const fleet = results[index]?.fleet;
        return fleet ? [{ characterId: subject.id, fleet }] : [];
      }),
      characterIds: subjects.map((subject) => subject.id),
      errors: subjects.flatMap((subject, index) => {
        const error = results[index]?.error;
        return error ? [{ characterId: subject.id, error }] : [];
      }),
      isPending: !hasHydrated || results.some((result) => result.isPending),
    }),
    [subjects, results, hasHydrated],
  );
}
