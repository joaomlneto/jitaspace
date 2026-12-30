"use client";

import { Card, Group, SimpleGrid, Stack, Text, Title } from "@mantine/core";

import type { CharacterFleetMembership, FleetSettings } from "@jitaspace/hooks";

import type { FleetRoster } from "~/lib/fleet/share";
import { MailMessageViewer } from "~/components/EveMail";
import { FLEET_ROLE_LABELS, positionName } from "~/lib/fleet/rows";
import { CharacterLink } from "./CharacterLink";
import { Fact } from "./Fact";
import classes from "./Fleet.module.css";

const yesNo = (value: boolean) => (value ? "Yes" : "No");

export interface FleetSummaryProps {
  bossId: number;
  /** The user's own characters in the fleet. */
  memberships: CharacterFleetMembership[];
  /** ESI's settings: only the boss can read them. */
  settings?: FleetSettings;
  /** The structure, from ESI or passed on by the boss's page. */
  roster?: FleetRoster;
  memberCount: number;
  /** Whether `memberCount` is the whole fleet, or only who we have heard of. */
  isComplete: boolean;
}

export function FleetSummary({
  bossId,
  memberships,
  settings,
  roster,
  memberCount,
  isComplete,
}: Readonly<FleetSummaryProps>) {
  const motd = settings?.motd ?? roster?.motd;
  return (
    <Card withBorder>
      <Stack gap="md">
        <SimpleGrid cols={{ base: 2, sm: 3, md: 4 }} spacing="md">
          <Fact label="Fleet boss" characterId={bossId}>
            <CharacterLink characterId={bossId} />
          </Fact>
          <Fact label={isComplete ? "Pilots" : "Pilots known"}>
            {memberCount}
          </Fact>
          {memberships.map(({ characterId, fleet }) => (
            <Fact
              key={characterId}
              label={memberships.length > 1 ? "Your position" : "Position"}
              characterId={characterId}
            >
              {memberships.length > 1 && (
                <>
                  <CharacterLink characterId={characterId} />
                  {": "}
                </>
              )}
              {FLEET_ROLE_LABELS[fleet.role]}
              <Text size="xs" className={classes.secondary}>
                {positionName(
                  { wingId: fleet.wing_id, squadId: fleet.squad_id },
                  roster?.wings,
                )}
              </Text>
            </Fact>
          ))}
          {settings && (
            <>
              <Fact label="Free move">{yesNo(settings.is_free_move)}</Fact>
              <Fact label="Advertised">{yesNo(settings.is_registered)}</Fact>
              <Fact label="EVE Voice">{yesNo(settings.is_voice_enabled)}</Fact>
            </>
          )}
        </SimpleGrid>
        {motd && (
          <Stack gap={4}>
            <Group gap="xs">
              <Title order={2} size="h5">
                Message of the day
              </Title>
            </Group>
            <div className={classes.motd}>
              <MailMessageViewer content={motd} />
            </div>
          </Stack>
        )}
      </Stack>
    </Card>
  );
}
