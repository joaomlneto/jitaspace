"use client";

import type { LocalizedRecord, NpcStationsRecord } from "@jitaspace/sde-client";

import type { SdeHookOptions } from "../useSde";
import { useSdeRecord } from "../useSde";

/**
 * An NPC station from the SDE. It has no name there: resolve that with
 * `useEsiName`, which ESI still serves. Player structures are `useStructure`.
 */
export type Station = LocalizedRecord<NpcStationsRecord>;

export const useStation = (
  stationId: number | undefined,
  options?: SdeHookOptions,
) => useSdeRecord("npcStations", stationId, options);
