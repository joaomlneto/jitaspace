"use client";

import { useMemo } from "react";

import { useFuzzworkRegionalMarketAggregates } from "@jitaspace/hooks";

import type { LPStoreItemType } from "./itemType";
import type { AugmentedOffer } from "./pricing";

interface UseAugmentedOffersArgs {
  corporations: { corporationId: number; name: string }[];
  types: LPStoreItemType[];
  offers: {
    offerId: number;
    corporationId: number;
    typeId: number;
    quantity: number;
    akCost: number | null;
    lpCost: number;
    iskCost: number;
    requiredItems: {
      typeId: number;
      quantity: number;
    }[];
  }[];
}

/** Jita's region (The Forge) — where market prices are sampled. */
const THE_FORGE_REGION_ID = 10000002;

/**
 * The LP store table's rows: builds id lookups from the server-resolved
 * props, fetches Jita market aggregates for every type, and augments each
 * offer — its required items, and what a blueprint builds and uses up — with
 * the resolved name and market stats.
 */
export function useAugmentedOffers({
  corporations,
  types,
  offers,
}: UseAugmentedOffersArgs): AugmentedOffer[] {
  const typeIds = useMemo(
    () => [
      ...new Set(
        types.flatMap(({ typeId, blueprint }) => [
          typeId,
          ...(blueprint
            ? [
                blueprint.product.typeId,
                ...blueprint.materials.map((material) => material.typeId),
              ]
            : []),
        ]),
      ),
    ],
    [types],
  );

  const marketStats = useFuzzworkRegionalMarketAggregates(
    typeIds,
    THE_FORGE_REGION_ID,
  );

  const typesById = useMemo(
    () => new Map(types.map((type) => [type.typeId, type])),
    [types],
  );

  const corporationNames = useMemo(() => {
    const map: Record<number, string> = {};
    corporations.forEach(
      (corporation) => (map[corporation.corporationId] = corporation.name),
    );
    return map;
  }, [corporations]);

  const augmentedOffers = useMemo<AugmentedOffer[]>(() => {
    const priced = <T extends { typeId: number }>(item: T) => ({
      ...item,
      marketStats: marketStats.data?.[item.typeId],
    });
    return offers.map((offer) => {
      const type = typesById.get(offer.typeId);
      return {
        ...priced(offer),
        requiredItems: offer.requiredItems.map((item) => ({
          ...priced(item),
          typeName: typesById.get(item.typeId)?.name,
        })),
        typeName: type?.name,
        group: type?.group,
        corporationName: corporationNames[offer.corporationId],
        blueprint: type?.blueprint && {
          product: priced(type.blueprint.product),
          materials: type.blueprint.materials.map(priced),
        },
      };
    });
  }, [offers, typesById, corporationNames, marketStats.data]);

  return augmentedOffers;
}
