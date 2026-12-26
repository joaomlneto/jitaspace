"use client";

import { Card, Group, Stack, Text } from "@mantine/core";

import { TypeAvatar, TypeName } from "@jitaspace/eve-components";

import type { WaitlistSummary } from "~/lib/fleet/waitlist";
import { CharacterLink } from "~/components/Fleet/CharacterLink";
import { Fact } from "~/components/Fleet/Fact";
import classes from "~/components/Fleet/Fleet.module.css";
import { useNow } from "~/components/PlanetaryInteraction/useNow";
import { waitText } from "~/lib/fleet/waitlist";

/** Leaders' pages check in at least once a minute while they are open. */
const LEADER_AWAY_AFTER_MS = 10 * 60 * 1000;

/** What anyone with the link may know about the waitlist. */
export function WaitlistSummaryCard({
  summary,
}: Readonly<{ summary: WaitlistSummary }>) {
  const now = useNow();
  const { bossId, waiting, longestWaitSince, ships, message } = summary;
  const awayMs = now === null ? 0 : now - summary.leaderSeenAt;
  return (
    <Card withBorder>
      <Stack gap="md">
        <Group gap="xl">
          <Fact label="Fleet boss" characterId={bossId}>
            <CharacterLink characterId={bossId} />
          </Fact>
          <Fact label="Waiting">
            {waiting} {waiting === 1 ? "pilot" : "pilots"}
          </Fact>
          {longestWaitSince !== undefined && now !== null && (
            <Fact label="Longest wait">{waitText(now - longestWaitSince)}</Fact>
          )}
        </Group>
        {message && (
          <Text size="sm" className={classes.message}>
            {message}
          </Text>
        )}
        {ships.length > 0 && (
          <Group gap="md">
            {ships.map(({ id, count }) => (
              <Group key={id} gap={6} wrap="nowrap">
                <TypeAvatar typeId={id} size="sm" alt="" />
                <Text size="sm">
                  {count} × <TypeName span inherit typeId={id} />
                </Text>
              </Group>
            ))}
          </Group>
        )}
        {awayMs > LEADER_AWAY_AFTER_MS && (
          <Text size="sm" className={classes.secondary}>
            No fleet commander has had this waitlist open for {waitText(awayMs)}
            .
          </Text>
        )}
      </Stack>
    </Card>
  );
}
