"use client";

import { Spoiler, Stack, Text } from "@mantine/core";

import type { FleetRow } from "~/lib/fleet/rows";
import { CharacterNames } from "./CharacterNames";
import classes from "./Fleet.module.css";

/** Who in the fleet can fly a fit, among those who told us. */
export function FleetVerdict({
  fitKey,
  rows,
}: Readonly<{ fitKey: string; rows: FleetRow[] }>) {
  const told = rows.flatMap(({ characterId, pilot }) => {
    const check = pilot?.fitChecks?.[fitKey];
    return check ? [{ characterId, ...check }] : [];
  });
  if (told.length === 0) return null;
  const able = told.filter(({ canFly }) => canFly);
  const unable = told.filter(({ canFly }) => !canFly);
  return (
    <Stack gap={0}>
      <Text size="sm" fw={500}>
        {able.length} of the {told.length}{" "}
        {told.length === 1 ? "pilot" : "pilots"} sharing this can fly it
      </Text>
      <Spoiler maxHeight={60} showLabel="Show all" hideLabel="Show less">
        {able.length > 0 && (
          <Text size="sm" className={classes.secondary}>
            Can:{" "}
            <CharacterNames ids={able.map(({ characterId }) => characterId)} />
          </Text>
        )}
        {unable.length > 0 && (
          <Text size="sm" className={classes.secondary}>
            Missing skills:{" "}
            <CharacterNames
              ids={unable.map(({ characterId }) => characterId)}
              detail={(_, index) => {
                const count = unable[index]?.missingSkills;
                return ` (${count} ${count === 1 ? "skill" : "skills"})`;
              }}
            />
          </Text>
        )}
      </Spoiler>
    </Stack>
  );
}
