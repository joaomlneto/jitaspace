"use client";

import { Badge, Group, Title } from "@mantine/core";

import type { LeaderWaitlist } from "~/lib/fleet/waitlist";
import classes from "~/components/Fleet/Fleet.module.css";

/** The panel's title, with how many are waiting once there is a waitlist. */
export function WaitlistHeading({
  waitlist,
}: Readonly<{ waitlist?: LeaderWaitlist | null }>) {
  return (
    <Group gap="xs">
      <Title order={2} size="h4">
        Waitlist
      </Title>
      {waitlist && (
        <>
          <Badge variant="light" className={classes.whole}>
            {waitlist.entries.length}
          </Badge>
          {!waitlist.isOpen && (
            <Badge variant="light" color="orange" className={classes.whole}>
              Paused
            </Badge>
          )}
        </>
      )}
    </Group>
  );
}
