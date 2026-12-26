"use client";

import type {
  LocalizedRecord,
  MapConstellationsRecord,
} from "@jitaspace/sde-client";

import type { SdeHookOptions } from "../useSde";
import { useSdeRecord } from "../useSde";

export type Constellation = LocalizedRecord<MapConstellationsRecord>;

export const useConstellation = (
  constellationId: number | undefined,
  options?: SdeHookOptions,
) => useSdeRecord("mapConstellations", constellationId, options);
