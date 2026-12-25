"use client";

import type {
  LocalizedRecord,
  MapSolarSystemsRecord,
} from "@jitaspace/sde-client";

import type { SdeHookOptions } from "../useSde";
import { useSdeRecord } from "../useSde";

export type SolarSystem = LocalizedRecord<MapSolarSystemsRecord>;

export const useSolarSystem = (
  solarSystemId: number | undefined,
  options?: SdeHookOptions,
) => useSdeRecord("mapSolarSystems", solarSystemId, options);
