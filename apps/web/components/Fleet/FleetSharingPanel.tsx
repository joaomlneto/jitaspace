"use client";

import { Alert, Card, Radio, Stack, Switch, Text, Title } from "@mantine/core";

import { EveEntityName } from "@jitaspace/eve-components";
import { useAuthStore } from "@jitaspace/hooks";

import type { FleetSyncError } from "~/lib/fleet/syncClient";
import { grantedScopesOf } from "~/lib/grantedScopes";
import { useFleetSession, useFleetSettings } from "./fleetStore";
import { GrantAccessButton } from "./GrantAccessButton";
import { PILOT_FIELDS } from "./pilotFields";
import { SharedFieldChoices } from "./SharedFieldChoices";
import { StatusChoice } from "./StatusChoice";
import { TransportChoice } from "./TransportChoice";

const ERROR_TEXT: Record<FleetSyncError, string> = {
  session: "This character's session has expired. Log in again to reconnect.",
  "not-in-a-fleet":
    "EVE says this character is no longer in the fleet. It can take a minute to notice a change.",
  unavailable:
    "The fleet could not be reached. Trying again every few seconds.",
};

export interface FleetSharingPanelProps {
  fleetId: number;
  /** The user's own characters in the fleet. */
  characterIds: number[];
  /** Whether one of them is the fleet's boss. */
  isBoss: boolean;
}

/** What the user tells the fleet about themself, to whom, and how. */
export function FleetSharingPanel({
  fleetId,
  characterIds,
  isBoss,
}: Readonly<FleetSharingPanelProps>) {
  const settings = useFleetSettings();
  const isSharing = settings.sharingFleetId === fleetId;
  const exchanges = useFleetSession((state) => state.exchanges);
  const characters = useAuthStore((state) => state.characters);

  const missingScopes = characterIds.flatMap((characterId) => {
    const granted = grantedScopesOf(
      characters[characterId]?.accessTokenPayload.scp,
    );
    const scopes = PILOT_FIELDS.filter(
      ({ field, scope }) => settings.fields[field] && !granted.includes(scope),
    ).map(({ scope }) => scope);
    return scopes.length > 0 ? [{ characterId, scopes }] : [];
  });
  const errors = characterIds.flatMap((characterId) => {
    const error = exchanges[characterId]?.error;
    return error ? [{ characterId, error }] : [];
  });

  return (
    <Card withBorder>
      <Stack gap="md">
        <Title order={2} size="h5">
          Share with the fleet
        </Title>
        <Switch
          checked={isSharing}
          onChange={(event) => {
            settings.setSharing(event.currentTarget.checked ? fleetId : null);
          }}
          label="Share my info with this fleet"
          description={`Nothing about ${
            characterIds.length > 1 ? "your characters" : "you"
          } is shared until you turn this on, and only while this page is open. It covers this fleet only: you will be asked again in the next one.`}
        />

        {errors.map(({ characterId, error }) => (
          <Alert key={characterId} color="orange">
            <Text size="sm">
              <EveEntityName
                span
                inherit
                fw={500}
                entityId={characterId}
                category="character"
              />
              : {ERROR_TEXT[error]}
            </Text>
          </Alert>
        ))}

        <Stack gap="xs" role="group" aria-label="Your status">
          {characterIds.map((characterId) => (
            <StatusChoice
              key={characterId}
              characterId={characterId}
              disabled={!isSharing}
            />
          ))}
        </Stack>

        <Radio.Group
          label="Who can see it"
          value={settings.audience}
          onChange={(value) => {
            settings.setAudience(value);
          }}
        >
          <Stack gap={6} mt={6}>
            <Radio
              value="leaders"
              label="The fleet boss and the fleet commander"
              disabled={!isSharing}
            />
            <Radio
              value="fleet"
              label="Everyone in the fleet"
              disabled={!isSharing}
            />
          </Stack>
        </Radio.Group>

        <SharedFieldChoices isBoss={isBoss} disabled={!isSharing} />

        {isSharing && missingScopes.length > 0 && (
          <Stack gap="xs" align="flex-start">
            <Text size="sm">
              JitaSpace cannot read everything you ticked. To share it, grant
              access:
            </Text>
            {missingScopes.map(({ characterId, scopes }) => (
              <GrantAccessButton
                key={characterId}
                characterId={characterId}
                scopes={scopes}
              />
            ))}
          </Stack>
        )}

        <TransportChoice characterIds={characterIds} />
      </Stack>
    </Card>
  );
}
