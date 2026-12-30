"use client";

import type { PropsWithChildren } from "react";
import { useEffect, useRef } from "react";

import type { CharacterSsoSession } from "@jitaspace/hooks";
import { useAuthStore } from "@jitaspace/hooks";

import { refreshCharacterToken } from "./EsiClientSSOAccessTokenInjector.actions";

type AddCharacter = (params: {
  accessToken: string;
  refreshToken: string;
}) => Promise<void>;
type MarkSessionExpired = (characterId: number) => void;

// Consecutive failed refreshes of one refresh token. Reset by a success, a new
// refresh token (sign-in) or a page load.
interface RefreshFailures {
  refreshToken: string;
  count: number;
  retryAt: number;
}

// Refresh-cadence tuning (all milliseconds).
const REFRESH_LEAD_MS = 30_000; // aim to refresh this long before expiry
const REFRESH_WINDOW_MS = 40_000; // lead + allowance for clock drift
const MIN_DELAY_MS = 1_000; // never schedule the next check sooner than this
const RETRY_BASE_DELAY_MS = 30_000; // first retry; doubles on every failure
const MAX_CONSECUTIVE_FAILURES = 8; // then stop until reload or sign-in
const IDLE_DELAY_MS = 5 * 60_000; // nothing refreshable: just re-check later
const STALE_DATA_SWEEP_MS = 5 * 60_000; // how often to look for stale ESI data

const retryDelay = (failures: number) =>
  RETRY_BASE_DELAY_MS * 2 ** (failures - 1);

// Marks the character in-flight for the lifetime of the attempt so the tick
// never presents an already-rotated refresh token twice.
async function refreshCharacterAndStore(
  character: { characterId: number; refreshToken: string },
  addCharacter: AddCharacter,
  markSessionExpired: MarkSessionExpired,
  inFlight: Set<number>,
  failures: Map<number, RefreshFailures>,
) {
  const { characterId, refreshToken } = character;
  inFlight.add(characterId);
  let failed = false;
  try {
    const outcome = await refreshCharacterToken(refreshToken);
    switch (outcome.status) {
      case "refreshed":
        await addCharacter({
          accessToken: outcome.accessToken,
          refreshToken: outcome.refreshTokenData,
        });
        break;
      case "requires-reauth":
        // EVE will not renew this token: flag the session, keep the character.
        markSessionExpired(characterId);
        break;
      case "error":
        failed = true;
        console.error(outcome.message);
        break;
    }
  } catch (error) {
    // Includes a client from an older deployment calling an action the server
    // no longer has, which fails the same way on every retry.
    failed = true;
    console.error(error);
  } finally {
    inFlight.delete(characterId);
  }

  if (!failed) {
    failures.delete(characterId);
    return;
  }
  const previous = failures.get(characterId);
  const count =
    previous?.refreshToken === refreshToken ? previous.count + 1 : 1;
  failures.set(characterId, {
    refreshToken,
    count,
    retryAt: Date.now() + retryDelay(count),
  });
}

export const EsiClientSSOAccessTokenInjector = ({
  children,
}: PropsWithChildren) => {
  const { addCharacter, markCharacterSessionExpired, characters } =
    useAuthStore();

  // Held in refs so they survive this component's effect re-runs.
  const inFlightRefreshes = useRef<Set<number>>(new Set());
  const refreshFailures = useRef<Map<number, RefreshFailures>>(new Map());

  // Rehydrates the persisted session, then keeps each character's affiliation
  // and corporation roles fresh. Both are re-read by addCharacter on every
  // token refresh, but a session restored from localStorage can sit for a long
  // time before its access token nears expiry — long enough for a character to
  // have changed corporation, or lost the roles that gate corporation
  // endpoints. The sweep reads the store imperatively and no-ops when nothing
  // is stale, so it neither depends on `characters` nor re-arms on its own
  // writes.
  useEffect(() => {
    // Torn down before rehydration settles: skip the first sweep entirely,
    // rather than arming an interval the cleanup has already run past.
    const teardown = new AbortController();
    let timer: ReturnType<typeof setInterval> | undefined;
    const sweep = () =>
      void useAuthStore.getState().refreshStaleCharacterData();

    void (async () => {
      await useAuthStore.persist.rehydrate();
      if (teardown.signal.aborted) return;
      sweep();
      timer = setInterval(sweep, STALE_DATA_SWEEP_MS);
    })();

    return () => {
      teardown.abort();
      clearInterval(timer);
    };
  }, []);

  // Refreshes tokens that expired or are close to expiring. The tick
  // re-schedules itself, because a failed refresh changes no store state and
  // would not otherwise re-run this effect.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let cancelled = false;
    const inFlight = inFlightRefreshes.current;
    const failures = refreshFailures.current;

    const expiresAt = (character: CharacterSsoSession) =>
      new Date(character.accessTokenExpirationDate).getTime();

    // Earliest time a retry is allowed, or `undefined` if never: the session is
    // dead, or this refresh token has failed too many times in a row.
    const retryAllowedAt = (character: CharacterSsoSession) => {
      if (character.sessionExpired) return undefined;
      const failed = failures.get(character.characterId);
      if (failed?.refreshToken !== character.refreshToken) return 0;
      return failed.count >= MAX_CONSECUTIVE_FAILURES
        ? undefined
        : failed.retryAt;
    };

    const scheduleNextTick = () => {
      const now = Date.now();
      const attempts = Object.values(characters).flatMap((character) => {
        const retryAt = retryAllowedAt(character);
        if (retryAt === undefined) return [];
        // Re-check once an in-flight refresh has had time to settle.
        if (inFlight.has(character.characterId))
          return [now + RETRY_BASE_DELAY_MS];
        return [Math.max(expiresAt(character) - REFRESH_LEAD_MS, retryAt)];
      });
      const delay =
        attempts.length === 0
          ? IDLE_DELAY_MS
          : Math.max(Math.min(...attempts) - now, MIN_DELAY_MS);
      timer = setTimeout(runTick, delay);
    };

    const runTick = () => {
      if (cancelled) return;
      const now = Date.now();
      for (const character of Object.values(characters)) {
        const retryAt = retryAllowedAt(character);
        if (
          retryAt === undefined ||
          retryAt > now ||
          inFlight.has(character.characterId) ||
          expiresAt(character) - now >= REFRESH_WINDOW_MS
        )
          continue;
        void refreshCharacterAndStore(
          character,
          addCharacter,
          markCharacterSessionExpired,
          inFlight,
          failures,
        );
      }
      scheduleNextTick();
    };

    scheduleNextTick();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [addCharacter, markCharacterSessionExpired, characters]);

  // TODO: another useEffect for when a token does expire, blocking it from being used to send requests to ESI!!!

  return children;
};
