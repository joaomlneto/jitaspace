"use client";

import { Text } from "@mantine/core";

import classes from "./Fleet.module.css";

/** How many pilots a card cannot speak for. */
export function UnknownPilots({
  known,
  total,
}: Readonly<{ known: number; total: number }>) {
  if (known >= total) return null;
  return (
    <Text size="xs" className={classes.secondary}>
      {known === 0
        ? "No pilot has shared this with you yet."
        : `Not known for ${total - known} of ${total} pilots.`}
    </Text>
  );
}
