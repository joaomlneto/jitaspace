"use client";

import type { LocalizedRecord, MapPlanetsRecord } from "@jitaspace/sde-client";
import { planetName } from "@jitaspace/sde-client";

import type { SdeHookOptions } from "../useSde";
import type { NamedCelestial } from "./celestial";
import { useNamedCelestial } from "./celestial";

export type Planet = NamedCelestial<"mapPlanets">;

const systemIdOf = (planet: LocalizedRecord<MapPlanetsRecord>) =>
  planet.solarSystemID;
const nameOf = (
  planet: LocalizedRecord<MapPlanetsRecord>,
  systemName: string,
) => planetName(systemName, planet.celestialIndex);

/** A planet from the SDE, with the name EVE shows for it ("Jita IV"). */
export const usePlanet = (
  planetId: number | undefined,
  options?: SdeHookOptions,
) => useNamedCelestial("mapPlanets", planetId, options, systemIdOf, nameOf);
