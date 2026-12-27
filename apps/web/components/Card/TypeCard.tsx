"use client";

import type { ReactNode } from "react";
import { memo } from "react";

import type { EntityCardVariant } from "@jitaspace/ui";
import {
  useCategory,
  useGroup,
  useMarketPrices,
  useType,
} from "@jitaspace/hooks";
import { TypeCardDisplay } from "@jitaspace/ui";

import { failedEntity, plainText, useEntityRefs } from "./useEntityRefs";

export interface TypeCardProps {
  typeId: number;
  variant?: EntityCardVariant;
  /** The image server's `render` (ships, structures) rather than the icon. */
  imageVariation?: "icon" | "render";
  headerRightSection?: ReactNode;
}

/** `TypeCardDisplay`, filled from the SDE and ESI market prices. */
export const TypeCard = memo(
  ({
    typeId,
    variant = "full",
    imageVariation,
    headerRightSection,
  }: TypeCardProps) => {
    const { data: type, isError } = useType(typeId);
    const { data: group, isError: groupFailed } = useGroup(type?.groupID);
    const { data: category, isError: categoryFailed } = useCategory(
      group?.categoryID,
    );
    const ref = useEntityRefs([isError ? typeId : undefined]);
    const { data: prices } = useMarketPrices();
    const price = prices[typeId];

    return (
      <TypeCardDisplay
        typeId={typeId}
        variant={variant}
        imageVariation={imageVariation}
        headerRightSection={headerRightSection}
        type={
          type
            ? {
                name: type.name,
                group: {
                  id: type.groupID,
                  name: group?.name ?? (groupFailed ? null : undefined),
                },
                category: group
                  ? {
                      id: group.categoryID,
                      name:
                        category?.name ?? (categoryFailed ? null : undefined),
                    }
                  : undefined,
                volume: type.packagedVolume ?? type.volume,
                mass: type.mass,
                // Most items hold nothing; 0 m³ there is noise, not information.
                capacity: type.capacity === 0 ? undefined : type.capacity,
                price: price?.average_price ?? price?.adjusted_price,
                description: plainText(type.description),
                unpublished: !type.published,
              }
            : failedEntity(isError, ref(typeId))
        }
      />
    );
  },
);
TypeCard.displayName = "TypeCard";
