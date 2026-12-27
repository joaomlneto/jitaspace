"use client";

import { memo } from "react";
import { Skeleton, Text } from "@mantine/core";

import { EveEntityCard } from "./EveEntityCard";

/** The popover this sits in already draws a frame. */
const FRAMELESS = { withBorder: false, p: 0, bg: "transparent" } as const;

export interface EveMailSenderCardDisplayProps {
  senderId?: number;
  isLoading?: boolean;
}

export const EveMailSenderCardDisplay = memo(
  ({ senderId, isLoading }: EveMailSenderCardDisplayProps) => {
    if (!senderId) {
      return (
        <Skeleton visible={isLoading}>
          <Text>Unknown</Text>
        </Skeleton>
      );
    }

    return (
      <EveEntityCard
        entityId={senderId}
        variant="compact"
        cardProps={FRAMELESS}
      />
    );
  },
);
EveMailSenderCardDisplay.displayName = "EveMailSenderCardDisplay";
