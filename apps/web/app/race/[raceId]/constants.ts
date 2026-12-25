import type { RaceTableName } from "./types";

/** The tables `/api/race/[raceId]/[table]` serves. */
export const RACE_TABLE_NAMES = [
  "items",
  "corporations",
  "stations",
  "alphaSkills",
  "racialSkills",
] as const satisfies readonly RaceTableName[];

export function isRaceTableName(value: string): value is RaceTableName {
  return (RACE_TABLE_NAMES as readonly string[]).includes(value);
}
