"use client";

import type { LocalizedRecord, MapMoonsRecord } from "@jitaspace/sde-client";
import { moonName } from "@jitaspace/sde-client";

import type { SdeHookOptions } from "../useSde";
import type { NamedCelestial } from "./celestial";
import { useNamedCelestial } from "./celestial";

export type Moon = NamedCelestial<"mapMoons">;

const systemIdOf = (moon: LocalizedRecord<MapMoonsRecord>) =>
  moon.solarSystemID;
const nameOf = (moon: LocalizedRecord<MapMoonsRecord>, systemName: string) =>
  moonName(systemName, moon.celestialIndex, moon.orbitIndex);

/** A moon from the SDE, with the name EVE shows for it ("Jita IV - Moon 4"). */
export const useMoon = (moonId: number | undefined, options?: SdeHookOptions) =>
  useNamedCelestial("mapMoons", moonId, options, systemIdOf, nameOf);
