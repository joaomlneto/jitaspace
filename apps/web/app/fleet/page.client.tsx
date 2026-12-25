"use client";

import { Container, Group, Stack, Title } from "@mantine/core";

import { WindowFleetIcon } from "@jitaspace/eve-icons";
import { FLEET_SCOPE } from "@jitaspace/hooks";

import { CurrentFleets } from "~/components/Fleet/CurrentFleets";
import { ScopeGuard, scopeGuardFeature } from "~/components/ScopeGuard";
import { characterApps } from "~/config/apps";

export default function FleetPage() {
  return (
    <ScopeGuard
      feature={scopeGuardFeature(characterApps.fleet)}
      requiredScopes={[FLEET_SCOPE]}
    >
      <Container size="xl">
        <Stack>
          <Group wrap="nowrap">
            <WindowFleetIcon width={48} height={48} alt="" />
            <Title order={1}>Fleet</Title>
          </Group>
          <CurrentFleets />
        </Stack>
      </Container>
    </ScopeGuard>
  );
}
