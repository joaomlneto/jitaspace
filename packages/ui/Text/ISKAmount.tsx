"use client";

import type { TextProps } from "@mantine/core";
import { memo, useMemo } from "react";
import { Skeleton, Text, Tooltip } from "@mantine/core";

import { abbreviateIsk } from "@jitaspace/utils";

export type ISKAmountProps = TextProps & {
  amount?: number;
  digits?: number;
  showFullAmount?: boolean;
};

export const ISKAmount = memo(
  ({
    amount,
    digits = 1,
    showFullAmount = false,
    ...otherProps
  }: ISKAmountProps) => {
    const formattedAmount = useMemo(() => {
      if (amount === undefined) return null;
      if (showFullAmount) return amount.toLocaleString();
      return abbreviateIsk(amount, digits);
    }, [amount, digits, showFullAmount]);

    if (amount == null)
      return (
        <Skeleton>
          <Text {...otherProps}>123456789</Text>
        </Skeleton>
      );

    return (
      <Tooltip
        color="dark"
        label={`${amount.toLocaleString(undefined, {
          minimumFractionDigits: 0,
          maximumFractionDigits: 2,
        })} ISK`}
      >
        <Text {...otherProps}>{formattedAmount} ISK</Text>
      </Tooltip>
    );
  },
);
ISKAmount.displayName = "ISKAmount";
