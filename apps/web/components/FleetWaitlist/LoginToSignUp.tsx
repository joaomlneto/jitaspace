"use client";

import { Card, Stack, Text, Title } from "@mantine/core";

import { LoginWithEveOnlineButton } from "@jitaspace/ui";

import { loginWithEveOnline } from "~/lib/eveOnlineLogin";
import { SIGN_UP_SCOPES } from "./signUpScopes";

/** Asks a logged-out visitor for the character they want to bring. */
export function LoginToSignUp() {
  return (
    <Card withBorder>
      <Stack gap="sm" align="flex-start">
        <Title order={2} size="h4">
          Sign up
        </Title>
        <Text size="sm">
          Log in with the character you want to bring. The page asks for your
          ship and saved fittings, to pick what you fly, and your skills, to
          check you can fly it.
        </Text>
        <LoginWithEveOnlineButton
          size="small"
          onClick={() => loginWithEveOnline(SIGN_UP_SCOPES)}
        />
      </Stack>
    </Card>
  );
}
