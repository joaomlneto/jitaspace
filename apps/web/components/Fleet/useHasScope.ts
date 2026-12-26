"use client";

import type { ESIScope } from "@jitaspace/esi-metadata";
import { useAuthStore } from "@jitaspace/hooks";

import { grantedScopesOf } from "~/lib/grantedScopes";

/** Whether one of the user's characters granted a scope. */
export function useHasScope() {
  const characters = useAuthStore((state) => state.characters);
  return (characterId: number, scope: ESIScope) =>
    grantedScopesOf(characters[characterId]?.accessTokenPayload.scp).includes(
      scope,
    );
}
