"use client";

import type { LocalizedRecord, RacesRecord } from "@jitaspace/sde-client";

import type { SdeHookOptions } from "../useSde";
import { useSdeRecord } from "../useSde";

export type Race = LocalizedRecord<RacesRecord>;

export const useRace = (raceId: number | undefined, options?: SdeHookOptions) =>
  useSdeRecord("races", raceId, options);
