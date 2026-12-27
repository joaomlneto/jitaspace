"use client";

import type { BloodlinesRecord, LocalizedRecord } from "@jitaspace/sde-client";

import type { SdeHookOptions } from "../useSde";
import { useSdeRecord } from "../useSde";

/**
 * A bloodline from the SDE. Its starter ship is its race's (`useRace`), which
 * is where ESI's `ship_type_id` came from too.
 */
export type Bloodline = LocalizedRecord<BloodlinesRecord>;

export const useBloodline = (
  bloodlineId: number | undefined,
  options?: SdeHookOptions,
) => useSdeRecord("bloodlines", bloodlineId, options);
