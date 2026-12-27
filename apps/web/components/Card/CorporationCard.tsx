"use client";

import type { CardProps } from "@mantine/core";
import type { ReactNode } from "react";
import { memo } from "react";

import type { EntityCardVariant } from "@jitaspace/ui";
import { useCorporation } from "@jitaspace/hooks";
import { CorporationCardDisplay } from "@jitaspace/ui";

import { failedEntity, plainText, useEntityRefs } from "./useEntityRefs";

export interface CorporationCardProps {
  corporationId: number;
  variant?: EntityCardVariant;
  headerRightSection?: ReactNode;
  /** Passed to the card frame, e.g. `withBorder={false}` to embed it. */
  cardProps?: Omit<CardProps, "children">;
}

/** `CorporationCardDisplay`, filled from ESI. */
export const CorporationCard = memo(
  ({
    corporationId,
    variant = "full",
    headerRightSection,
    cardProps,
  }: CorporationCardProps) => {
    const { data, isError } = useCorporation(corporationId);
    const corporation = data?.data;
    const ref = useEntityRefs([
      isError ? corporationId : undefined,
      corporation?.alliance_id,
      corporation?.ceo_id,
      corporation?.creator_id,
    ]);
    // ESI reports tax rates as percentages (10.0 means 10%) since
    // compatibility date 2026-08-18. Guard the value, not just its container:
    // a payload without it should read "N/A" rather than throw.
    const taxRates = corporation?.tax_rates;

    return (
      <CorporationCardDisplay
        corporationId={corporationId}
        variant={variant}
        headerRightSection={headerRightSection}
        cardProps={cardProps}
        corporation={
          corporation
            ? {
                name: corporation.name,
                ticker: corporation.ticker,
                alliance: ref(corporation.alliance_id),
                ceo: ref(corporation.ceo_id),
                creator: ref(corporation.creator_id),
                memberCount: corporation.member_count,
                taxRate:
                  typeof taxRates?.isk === "number" ? taxRates.isk : undefined,
                shares: corporation.shares,
                dateFounded: corporation.date_founded
                  ? new Date(corporation.date_founded)
                  : undefined,
                warEligible: corporation.war_eligible,
                description: plainText(corporation.description),
                url: corporation.url,
                palette: corporation.palette,
              }
            : failedEntity(isError, ref(corporationId))
        }
      />
    );
  },
);
CorporationCard.displayName = "CorporationCard";
