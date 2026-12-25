"use client";

import { Text } from "@mantine/core";

import classes from "~/components/Fleet/Fleet.module.css";
import { useNow } from "~/components/PlanetaryInteraction/useNow";
import { waitText } from "~/lib/fleet/waitlist";

/** A page in the background still checks in about once a minute. */
const AWAY_AFTER_MS = 3 * 60 * 1000;

/** Says when a waiting pilot no longer has the page open. */
export function LastSeen({ at }: Readonly<{ at: number }>) {
  const now = useNow();
  if (now === null || now - at < AWAY_AFTER_MS) return null;
  return (
    <Text size="xs" className={classes.secondary}>
      Page closed {waitText(now - at)} ago
    </Text>
  );
}
