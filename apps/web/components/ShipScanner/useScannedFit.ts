"use client";

import { useMemo } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { FittingItemFlag } from "@jitaspace/hooks";
import { postUniverseIds } from "@jitaspace/esi-client";

import type { ShipScan } from "~/lib/shipScan";
import { mergeShipScans, scannedItems } from "~/lib/shipScan";

/** What several scans saw between them, with EVE's id for every module. */
export function useScannedFit(scans: readonly ShipScan[]) {
  const scanned = useMemo(() => scannedItems(mergeShipScans(scans)), [scans]);
  const names = useMemo(
    () => [...new Set(scanned.map(({ name }) => name))],
    [scanned],
  );
  const lookup = useQuery({
    queryKey: ["type-ids-by-name", names],
    queryFn: async () =>
      (await postUniverseIds(names)).data.inventory_types ?? [],
    enabled: names.length > 0,
    staleTime: Number.POSITIVE_INFINITY,
    // The modules already named stay up while a new scan's are looked up.
    placeholderData: keepPreviousData,
  });
  const typeIds = new Map(lookup.data?.map(({ id, name }) => [name, id]));
  const itemsOf = (scan: ShipScan) =>
    scannedItems(scan).flatMap(({ name, flag, quantity }) => {
      const typeId = typeIds.get(name);
      return typeId === undefined
        ? []
        : [{ typeId, flag: flag as FittingItemFlag, quantity }];
    });

  return {
    items: itemsOf(mergeShipScans(scans)),
    /** The modules of one of the scans. */
    itemsOf,
    /** Names EVE has no item for. Only meaningful once `isComplete`. */
    unknown: names.filter((name) => !typeIds.has(name)),
    /** Whether every name has been looked up. */
    isComplete: lookup.isSuccess && !lookup.isPlaceholderData,
    isError: lookup.isError,
  };
}
