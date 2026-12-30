"use client";

import { Button, Text } from "@mantine/core";

import type { ESIScope } from "@jitaspace/esi-metadata";
import { EveEntityAvatar, EveEntityName } from "@jitaspace/eve-components";
import { useAuthStore } from "@jitaspace/hooks";

import { loginWithEveOnline } from "~/lib/eveOnlineLogin";
import { grantedScopesOf } from "~/lib/grantedScopes";

/**
 * Signs one character in again with more scopes. The new token replaces the
 * old one, so it asks for everything the character already granted as well.
 */
export function GrantAccessButton({
  characterId,
  scopes,
  label = "Grant access",
}: Readonly<{ characterId: number; scopes: ESIScope[]; label?: string }>) {
  const granted = useAuthStore(
    (state) => state.characters[characterId]?.accessTokenPayload.scp,
  );
  return (
    <Button
      size="compact-sm"
      variant="default"
      leftSection={
        <EveEntityAvatar
          entityId={characterId}
          category="character"
          size={16}
          alt=""
        />
      }
      onClick={() => {
        loginWithEveOnline([...grantedScopesOf(granted), ...scopes]);
      }}
    >
      <EveEntityName span inherit entityId={characterId} category="character" />
      <Text span inherit fw={400}>
        &nbsp;· {label}
      </Text>
    </Button>
  );
}
