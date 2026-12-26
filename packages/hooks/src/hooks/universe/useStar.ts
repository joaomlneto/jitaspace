"use client";

import type { LocalizedRecord, MapStarsRecord } from "@jitaspace/sde-client";
import { starName } from "@jitaspace/sde-client";

import type { SdeHookOptions } from "../useSde";
import type { NamedCelestial } from "./celestial";
import { useNamedCelestial } from "./celestial";

/** A star, with its physical data under `statistics`. */
export type Star = NamedCelestial<"mapStars">;

const systemIdOf = (star: LocalizedRecord<MapStarsRecord>) =>
  star.solarSystemID;
const nameOf = (_star: LocalizedRecord<MapStarsRecord>, systemName: string) =>
  starName(systemName);

/** A star from the SDE, with the name EVE shows for it ("Jita - Star"). */
export const useStar = (starId: number | undefined, options?: SdeHookOptions) =>
  useNamedCelestial("mapStars", starId, options, systemIdOf, nameOf);
