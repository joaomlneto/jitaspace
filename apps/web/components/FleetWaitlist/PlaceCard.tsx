"use client";

import { useState } from "react";
import { Button, Card, Group, Stack, Text, Title } from "@mantine/core";

import {
  EveEntityAvatar,
  EveEntityName,
  TypeAvatar,
  TypeName,
} from "@jitaspace/eve-components";

import type { WaitlistEntry } from "~/lib/fleet/waitlist";
import classes from "~/components/Fleet/Fleet.module.css";
import { openFit } from "~/components/Fleet/openFit";
import { ApplicationForm } from "./ApplicationForm";
import { usePlaceAction } from "./usePlaceAction";
import { WaitlistStatusBadge } from "./WaitlistStatusBadge";
import { WaitTime } from "./WaitTime";

const STATUS_TEXT: Record<WaitlistEntry["status"], string> = {
  pending: "A fleet commander will look at your ship.",
  approved: "You are approved. Stay close to EVE: an invite should follow.",
  rejected: "Not with this. You can change your ship and try again.",
  invited: "The invite is on its way in EVE. Accept it there.",
};

/** One of the user's characters that is on the waitlist. */
export function PlaceCard({
  code,
  characterId,
  entry,
}: Readonly<{ code: string; characterId: number; entry: WaitlistEntry }>) {
  const [isChanging, setIsChanging] = useState(false);
  const { mutate, isPending, error } = usePlaceAction(code, characterId);
  const { fit, note, status, reason, joinedAt } = entry;
  return (
    <Card withBorder>
      <Stack gap="sm">
        <Group justify="space-between">
          <Group gap="sm" wrap="nowrap">
            <EveEntityAvatar
              entityId={characterId}
              category="character"
              size="md"
              alt=""
            />
            <Title order={2} size="h5">
              <EveEntityName
                span
                inherit
                entityId={characterId}
                category="character"
              />
            </Title>
          </Group>
          <Group gap="xs">
            <WaitTime since={joinedAt} />
            <WaitlistStatusBadge status={status} />
          </Group>
        </Group>
        <Text size="sm">
          {STATUS_TEXT[status]}
          {reason && ` Reason: ${reason}`}
        </Text>
        {isChanging ? (
          <ApplicationForm
            code={code}
            characterId={characterId}
            current={entry}
            onDone={() => setIsChanging(false)}
          />
        ) : (
          <>
            <Group gap="xs" wrap="nowrap">
              <TypeAvatar typeId={fit.shipTypeId} size="sm" alt="" />
              <Stack gap={0}>
                <Text size="sm">
                  <TypeName span inherit typeId={fit.shipTypeId} />
                  {fit.items.length > 0 && ` · ${fit.name}`}
                </Text>
                {note && (
                  <Text size="xs" className={classes.secondary}>
                    {note}
                  </Text>
                )}
              </Stack>
            </Group>
            {error && (
              <Text size="sm" c="red" role="alert">
                {error.message}
              </Text>
            )}
            <Group gap="xs">
              {fit.items.length > 0 && (
                <Button
                  size="compact-sm"
                  variant="default"
                  onClick={() => openFit(fit)}
                >
                  View fit
                </Button>
              )}
              <Button
                size="compact-sm"
                variant="default"
                onClick={() => setIsChanging(true)}
              >
                Change
              </Button>
              <Button
                size="compact-sm"
                variant="default"
                loading={isPending}
                onClick={() => mutate({ action: "leave" })}
              >
                Leave the waitlist
              </Button>
            </Group>
          </>
        )}
      </Stack>
    </Card>
  );
}
