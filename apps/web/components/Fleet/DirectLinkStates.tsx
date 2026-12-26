"use client";

import { Text } from "@mantine/core";

import classes from "./Fleet.module.css";
import { useFleetSession } from "./fleetStore";

/** How the direct connections to the other pilots are doing. */
export function DirectLinkStates({
  characterIds,
}: Readonly<{ characterIds: number[] }>) {
  const exchanges = useFleetSession((state) => state.exchanges);
  const links = characterIds.flatMap((id) => exchanges[id]?.links ?? []);
  const count = (wanted: string) =>
    links.filter(({ state }) => state === wanted).length;
  if (links.length === 0) {
    return (
      <Text size="sm" className={classes.secondary}>
        No one else in the fleet has chosen direct connections yet.
      </Text>
    );
  }
  return (
    <Text size="sm">
      {count("open")} connected, {count("connecting")} connecting,{" "}
      {count("failed")} failed
      {count("failed") > 0 &&
        ". Failed connections are tried again every minute; if they keep failing, your network or theirs does not allow them"}
      .
    </Text>
  );
}
