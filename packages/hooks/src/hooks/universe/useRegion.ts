"use client";

import type { LocalizedRecord, MapRegionsRecord } from "@jitaspace/sde-client";

import type { SdeHookOptions } from "../useSde";
import { useSdeRecord, useSdeTable } from "../useSde";

export type Region = LocalizedRecord<MapRegionsRecord>;

export const useRegion = (
  regionId: number | undefined,
  options?: SdeHookOptions,
) => useSdeRecord("mapRegions", regionId, options);

const regionIdsOf = (regions: MapRegionsRecord[]) =>
  regions.map((region) => region.regionID);

/**
 * Every region's id: k-space, wormhole, Abyssal and the rest — the list ESI's
 * `GET /universe/regions` used to return.
 */
export const useRegionIds = (options?: SdeHookOptions) =>
  useSdeTable("mapRegions", regionIdsOf, options);
