"use client";

import { Alert, Stack, Text } from "@mantine/core";

import classes from "~/components/Fleet/Fleet.module.css";
import { GrantAccessButton } from "~/components/Fleet/GrantAccessButton";
import { WRITE_FLEET } from "./useFleetInvite";

/** Why a leader cannot send invites, and what the boss can do about it. */
export function InviteNotice({
  isBoss,
  canInvite,
  leaderId,
}: Readonly<{ isBoss: boolean; canInvite: boolean; leaderId: number }>) {
  if (!isBoss) {
    return (
      <Text size="sm" className={classes.secondary}>
        EVE lets only the fleet boss send invites, from their own page. You can
        approve and turn down pilots here.
      </Text>
    );
  }
  if (canInvite) return null;
  return (
    <Alert color="blue" title="Invite from here">
      <Stack gap="xs" align="flex-start">
        <Text size="sm">
          With access to your fleet, this page can send EVE&apos;s fleet invites
          for you. It uses it for nothing else, and only when you press Invite.
        </Text>
        <GrantAccessButton
          characterId={leaderId}
          scopes={[WRITE_FLEET]}
          label="Grant access to send invites"
        />
      </Stack>
    </Alert>
  );
}
