"use client";

import { Alert } from "@mantine/core";
import { useQueries } from "@tanstack/react-query";

import { useAuthStore, useEsiNameLookup } from "@jitaspace/hooks";

import type { WaitlistEntry } from "~/lib/fleet/waitlist";
import { WAITLIST_INTERVAL_MS } from "~/lib/fleet/waitlist";
import { pilotRequest } from "~/lib/fleet/waitlistClient";
import { LoginToSignUp } from "./LoginToSignUp";
import { NotifyMe } from "./NotifyMe";
import { PlaceCard } from "./PlaceCard";
import { PlaceNews } from "./PlaceNews";
import { SignUpCard } from "./SignUpCard";
import { SignUpsPaused } from "./SignUpsPaused";
import { placeKey } from "./usePlaceAction";

/** The user's characters, on the waitlist or able to join it. */
export function OwnPilots({
  code,
  isOpen,
}: Readonly<{ code: string; isOpen: boolean }>) {
  const characters = useAuthStore((state) => state.characters);
  const pilots = Object.values(characters).filter(
    ({ sessionExpired }) => !sessionExpired,
  );
  const names = useEsiNameLookup(
    pilots.map(({ characterId }) => ({
      id: characterId,
      category: "character" as const,
    })),
  );
  const nameOf = (id: number) => names[id.toString()]?.value?.name ?? "…";
  const places = useQueries({
    queries: pilots.map(({ characterId, accessToken }) => ({
      queryKey: placeKey(code, characterId),
      queryFn: () => pilotRequest(code, accessToken, { action: "read" }),
      // Only who is on the list has news to wait for.
      refetchInterval: (query: { state: { data?: WaitlistEntry | null } }) =>
        query.state.data ? WAITLIST_INTERVAL_MS : (false as const),
      // EVE is usually in front of the browser.
      refetchIntervalInBackground: true,
    })),
  });

  if (pilots.length === 0) {
    if (!isOpen) return <SignUpsPaused />;
    return <LoginToSignUp />;
  }

  const mine = pilots.map(({ characterId }, index) => ({
    characterId,
    entry: places[index]?.data,
    error: places[index]?.error,
  }));
  const free = mine.filter(({ entry }) => entry === null);
  const failure = mine.find(({ error }) => error)?.error;
  return (
    <>
      {mine.map(({ characterId, entry }) => (
        <PlaceNews
          key={characterId}
          characterId={characterId}
          name={nameOf(characterId)}
          entry={entry}
        />
      ))}
      {failure && (
        <Alert color="orange" title="Your place may be out of date">
          {failure.message}
        </Alert>
      )}
      {mine.some(({ entry }) => entry) && <NotifyMe />}
      {mine.map(
        ({ characterId, entry }) =>
          entry && (
            <PlaceCard
              key={characterId}
              code={code}
              characterId={characterId}
              entry={entry}
            />
          ),
      )}
      {isOpen ? (
        <SignUpCard
          code={code}
          characterIds={free.map(({ characterId }) => characterId)}
          names={nameOf}
        />
      ) : (
        <SignUpsPaused />
      )}
    </>
  );
}
