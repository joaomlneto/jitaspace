"use client";

import type { PropsWithChildren, ReactElement } from "react";
import { useMemo } from "react";

import type { ESIScope } from "@jitaspace/esi-metadata";
import {
  useAuthStoreHasHydrated,
  useSelectedCharacter,
} from "@jitaspace/hooks";

import type { ScopeGuardFeature } from "./RequestPermissionsBanner";
import { RequestPermissionsBanner } from "./RequestPermissionsBanner";

export interface ScopeGuardProps {
  requiredScopes?: ESIScope[];
  loadingScopesComponent?: ReactElement;
  insufficientScopesComponent?: ReactElement;
  /** Introduces the page to a logged-out visitor; see `RequestPermissionsBanner`. */
  feature?: ScopeGuardFeature;
}

export function ScopeGuard({
  requiredScopes = [],
  loadingScopesComponent,
  insufficientScopesComponent,
  feature,
  children,
}: PropsWithChildren<ScopeGuardProps>) {
  const selectedCharacter = useSelectedCharacter();
  const hasHydrated = useAuthStoreHasHydrated();
  const grantedScopes = useMemo(
    () => selectedCharacter?.accessTokenPayload.scp ?? [],
    [selectedCharacter],
  );

  // If no scopes are required, just pass through.
  if (requiredScopes.length === 0) return children;

  // The persisted session hasn't rehydrated yet, so we don't know whether the
  // user has the required scopes. Show the loading placeholder (which can
  // reserve the content's space) instead of briefly flashing the permission
  // banner before the session loads.
  if (!hasHydrated) return loadingScopesComponent ?? null;

  // Scopes are missing! Do not display children.
  if (
    requiredScopes.some(
      (requiredScope) => !grantedScopes.includes(requiredScope),
    )
  ) {
    return (
      insufficientScopesComponent ?? (
        <RequestPermissionsBanner
          requiredScopes={requiredScopes}
          feature={feature}
        />
      )
    );
  }

  // We are authenticated and have the required scopes. Render children.
  return children;
}
