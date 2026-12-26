"use client";

import type { ReactNode } from "react";
import { useMemo } from "react";
import {
  Button,
  Center,
  Collapse,
  Container,
  Group,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { openContextModal } from "@mantine/modals";

import type { ESIScope } from "@jitaspace/esi-metadata";
import { useSelectedCharacter } from "@jitaspace/hooks";
import { LoginWithEveOnlineButton } from "@jitaspace/ui";

import { loginWithEveOnline } from "~/lib/eveOnlineLogin";
import classes from "./RequestPermissionsBanner.module.css";
import { ScopesTable } from "./ScopesTable";

/**
 * What a guarded page is, told to a visitor who is not logged in. The icon is
 * an element rather than a component so a server layout can pass it to this
 * client component; build one from an app with `scopeGuardFeature`.
 */
export interface ScopeGuardFeature {
  name: string;
  description: string;
  icon?: ReactNode;
}

export interface RequestPermissionsBannerProps {
  requiredScopes: ESIScope[];
  /**
   * The page's feature. A logged-out visitor, and the search crawlers that see
   * the page the same way, get its name and description rather than a
   * "missing scopes" message they have no context for.
   */
  feature?: ScopeGuardFeature;
}

export function RequestPermissionsBanner({
  requiredScopes,
  feature,
}: Readonly<RequestPermissionsBannerProps>) {
  const selectedCharacter = useSelectedCharacter();
  const grantedScopes = useMemo(
    () => selectedCharacter?.accessTokenPayload.scp ?? [],
    [selectedCharacter],
  );

  const [openGrantedScopesTable, { toggle: toggleGrantedScopesTable }] =
    useDisclosure(false);

  const missingScopes = requiredScopes.filter(
    (scope) => !grantedScopes.includes(scope),
  );

  const loginButtons = (
    <Group gap="md" justify="center">
      <LoginWithEveOnlineButton
        size="small"
        onClick={() => {
          loginWithEveOnline([...grantedScopes, ...missingScopes]);
        }}
      />
      <Button
        size="xs"
        variant="default"
        onClick={() => {
          openContextModal({
            modal: "login",
            title: "Login",
            size: "xl",
            centered: false,
            innerProps: {
              scopes: [...new Set([...missingScopes, ...grantedScopes])],
            },
          });
        }}
      >
        Customize
      </Button>
    </Group>
  );

  if (!selectedCharacter) {
    return (
      <Container className={classes.root}>
        <Stack align="center" gap="xs">
          {feature?.icon}
          <Title className={classes.title}>
            {feature?.name ?? "Log in to continue"}
          </Title>
          {feature && (
            <Text size="lg" ta="center">
              {feature.description}
            </Text>
          )}
        </Stack>
        <Text c="dimmed" size="md" ta="center" className={classes.description}>
          Log in with your EVE Online account to use this page. JitaSpace asks
          only for the permissions listed below; click Customize to choose which
          ones to grant.
        </Text>
        {loginButtons}
        <Title order={2} size="h4" ta="center" mt="xl">
          Permissions requested
        </Title>
        <ScopesTable scopes={missingScopes} />
      </Container>
    );
  }

  return (
    <Container className={classes.root}>
      <Title className={classes.title}>Insufficient Scopes</Title>
      <Text c="dimmed" size="md" ta="center" className={classes.description}>
        We must request additional scopes to continue.
        <br />
        Click the login button to request them.
        <br />
        Alternatively, click the customize button to control which scopes are
        requested.
      </Text>
      {loginButtons}
      <Title order={2} size="h4" ta="center" mt="xl">
        Missing Scopes
      </Title>
      <ScopesTable scopes={missingScopes} />
      {grantedScopes.length > 0 && (
        <>
          <Center>
            <Button
              c="dimmed"
              variant="subtle"
              onClick={toggleGrantedScopesTable}
            >
              Show already granted scopes
            </Button>
          </Center>
          <Collapse expanded={openGrantedScopesTable}>
            <ScopesTable scopes={grantedScopes} />
          </Collapse>
        </>
      )}
    </Container>
  );
}
