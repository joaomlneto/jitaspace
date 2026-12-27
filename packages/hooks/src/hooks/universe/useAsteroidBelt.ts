"use client";

import type {
  LocalizedRecord,
  MapAsteroidBeltsRecord,
} from "@jitaspace/sde-client";
import { asteroidBeltName } from "@jitaspace/sde-client";

import type { SdeHookOptions } from "../useSde";
import type { NamedCelestial } from "./celestial";
import { useNamedCelestial } from "./celestial";

export type AsteroidBelt = NamedCelestial<"mapAsteroidBelts">;

const systemIdOf = (belt: LocalizedRecord<MapAsteroidBeltsRecord>) =>
  belt.solarSystemID;
const nameOf = (
  belt: LocalizedRecord<MapAsteroidBeltsRecord>,
  systemName: string,
) => asteroidBeltName(systemName, belt.celestialIndex, belt.orbitIndex);

/**
 * An asteroid belt from the SDE, with the name EVE shows for it
 * ("Tanoo I - Asteroid Belt 1").
 */
export const useAsteroidBelt = (
  asteroidBeltId: number | undefined,
  options?: SdeHookOptions,
) =>
  useNamedCelestial(
    "mapAsteroidBelts",
    asteroidBeltId,
    options,
    systemIdOf,
    nameOf,
  );
