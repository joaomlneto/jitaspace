"use client";

import type {
  LocalizedRecord,
  MapStargatesRecord,
} from "@jitaspace/sde-client";
import { stargateName } from "@jitaspace/sde-client";

import type { SdeHookOptions } from "../useSde";
import type { NamedCelestial } from "./celestial";
import { useNamedCelestial } from "./celestial";

export type Stargate = NamedCelestial<"mapStargates">;

/** A stargate is named after where it leads, not where it is. */
const systemIdOf = (stargate: LocalizedRecord<MapStargatesRecord>) =>
  stargate.destination.solarSystemID;
const nameOf = (
  _stargate: LocalizedRecord<MapStargatesRecord>,
  systemName: string,
) => stargateName(systemName);

/**
 * A stargate from the SDE, with the name EVE shows for it
 * ("Stargate (Maurasi)").
 */
export const useStargate = (
  stargateId: number | undefined,
  options?: SdeHookOptions,
) => useNamedCelestial("mapStargates", stargateId, options, systemIdOf, nameOf);
