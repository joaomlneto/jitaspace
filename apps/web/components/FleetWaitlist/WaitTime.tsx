"use client";

import { Badge } from "@mantine/core";

import classes from "~/components/Fleet/Fleet.module.css";
import { useNow } from "~/components/PlanetaryInteraction/useNow";
import { waitColor, waitText } from "~/lib/fleet/waitlist";

/** How long somebody has been waiting; its colour warms as they do. */
export function WaitTime({ since }: Readonly<{ since: number }>) {
  const now = useNow();
  if (now === null) return null;
  const waited = now - since;
  return (
    <Badge
      variant="light"
      color={waitColor(waited)}
      tt="none"
      className={classes.whole}
    >
      {waitText(waited)}
    </Badge>
  );
}
