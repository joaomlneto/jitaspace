"use client";

import { useEffect, useMemo } from "react";
import dynamic from "next/dynamic";
import {
  ActionIcon,
  Anchor,
  Badge,
  Box,
  Group,
  Paper,
  SimpleGrid,
  Skeleton,
  Stack,
  Tabs,
  Text,
  Title,
  Tooltip,
} from "@mantine/core";
import { parseAsStringLiteral, useQueryState, useQueryStates } from "nuqs";
import posthog from "posthog-js";

import type { RegionalMarketOrder } from "@jitaspace/hooks";
import { TypeAvatar } from "@jitaspace/eve-components";
import { SystemStarHollowIcon, SystemStarIcon } from "@jitaspace/eve-icons";
import { useTypeMarketOrders } from "@jitaspace/hooks";

import { HoverPrefetchLink } from "~/components/Link";
import {
  formatIsk,
  MarketOrdersDataTable,
  OrderLocation,
} from "~/components/Market";
import { MarketPriceHistorySkeleton } from "~/components/Market/MarketPriceHistorySkeleton";
import {
  priceHistoryParsers,
  priceHistoryUrlKeys,
} from "~/components/Market/priceHistoryParams";
import { BrowseMarketButton } from "~/layouts";
import { useQuickbarHydrated, useQuickbarStore } from "~/lib/quickbar";

const MARKET_TABS = ["sell", "buy", "history"] as const;

/**
 * Recharts is only needed once the history tab opens, so it is not part of
 * the bundle every market page loads for its order tables.
 */
const MarketPriceHistory = dynamic(
  () =>
    import("~/components/Market/MarketPriceHistory").then(
      (module) => module.MarketPriceHistory,
    ),
  { ssr: false, loading: () => <MarketPriceHistorySkeleton /> },
);

/** A tab label that drops its second word where three tabs would not fit. */
function TabLabel({ short, rest }: Readonly<{ short: string; rest: string }>) {
  return (
    <>
      {short}
      <Box component="span" visibleFrom="xs">
        {` ${rest}`}
      </Box>
    </>
  );
}

/**
 * What the item is, read on the server so crawlers and the first render have
 * it: the orders come from ESI, which bars crawlers.
 */
export interface MarketItem {
  typeId: number;
  name: string;
  /** Plain text with line breaks; empty for an item without a description. */
  description: string;
  volume: number | null;
  group: string;
  category: string;
  /** Market group names, from the top of the market down to the item's own. */
  marketPath: string[];
}

/** Adds the item to the market quickbar, or takes it off. */
function QuickbarStar({
  typeId,
  typeName,
}: Readonly<{ typeId: number; typeName: string }>) {
  const hydrated = useQuickbarHydrated();
  const inQuickbar = useQuickbarStore((state) => typeId in state.items);
  const label = inQuickbar
    ? `Remove ${typeName} from your quickbar`
    : `Add ${typeName} to your quickbar`;

  return (
    <Tooltip label={inQuickbar ? "On your quickbar" : "Add to quickbar"}>
      <ActionIcon
        variant="subtle"
        color={inQuickbar ? "yellow" : "gray"}
        aria-label={label}
        aria-pressed={inQuickbar}
        // Until the stored quickbar is read, the star cannot say which it is.
        disabled={!hydrated}
        onClick={() => {
          const store = useQuickbarStore.getState();
          if (inQuickbar) store.removeItem(typeId);
          else store.addItem(typeId);
        }}
      >
        {inQuickbar ? (
          <SystemStarIcon size={20} color="currentColor" alt="" />
        ) : (
          <SystemStarHollowIcon size={20} color="currentColor" alt="" />
        )}
      </ActionIcon>
    </Tooltip>
  );
}

/** The cheapest sell order, or the highest-paying buy order. */
function bestOrder(
  orders: RegionalMarketOrder[],
  isBetter: (price: number, best: number) => boolean,
): RegionalMarketOrder | undefined {
  let best: RegionalMarketOrder | undefined;
  for (const order of orders) {
    if (!best || isBetter(order.price, best.price)) best = order;
  }
  return best;
}

/**
 * The best price on one side of the market, and where it is. No spread: the
 * two best orders are usually regions apart, so their difference says nothing
 * a trader can act on (Tritanium's came out at -235%).
 */
function BestPrice({
  label,
  order,
  isLoading,
}: Readonly<{
  label: string;
  order?: RegionalMarketOrder;
  isLoading: boolean;
}>) {
  // Loading is not "No orders": the server's HTML is always loading.
  const placeholder = isLoading ? "\u00A0" : "No orders";
  return (
    <Paper withBorder p="sm" radius="md" miw={0}>
      <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
        {label}
      </Text>
      {/* Skeletons sized like the loaded text, so nothing shifts on arrival. */}
      <Skeleton visible={isLoading}>
        <Text fw={700} size="lg" truncate>
          {order ? formatIsk(order.price) : placeholder}
        </Text>
      </Skeleton>
      <Skeleton visible={isLoading} mt={4}>
        <Text size="xs" component="div" mih={20}>
          {order && <OrderLocation order={order} />}
        </Text>
      </Skeleton>
    </Paper>
  );
}

export default function MarketTypePage({
  item,
}: Readonly<{ item: MarketItem }>) {
  const { typeId, name } = item;
  const { data, isLoading } = useTypeMarketOrders(typeId);
  const [tab, setTab] = useQueryState(
    "tab",
    parseAsStringLiteral(MARKET_TABS).withDefault("sell"),
  );
  // The history tab's region and range mean nothing on the order tabs: drop
  // them on the way out, so a shared Sell link doesn't carry them.
  const [, setHistoryParams] = useQueryStates(priceHistoryParsers, {
    urlKeys: priceHistoryUrlKeys,
  });

  useEffect(() => {
    posthog.capture("market_item_viewed", { type_id: typeId });
  }, [typeId]);

  const mergedRegionalOrders = useMemo(
    () => Object.values(data).flat(),
    [data],
  );
  const sellOrders = useMemo(
    () => mergedRegionalOrders.filter((order) => !order.is_buy_order),
    [mergedRegionalOrders],
  );
  const buyOrders = useMemo(
    () => mergedRegionalOrders.filter((order) => order.is_buy_order),
    [mergedRegionalOrders],
  );
  const bestSell = useMemo(
    () => bestOrder(sellOrders, (price, best) => price < best),
    [sellOrders],
  );
  const bestBuy = useMemo(
    () => bestOrder(buyOrders, (price, best) => price > best),
    [buyOrders],
  );

  return (
    <Stack gap="lg">
      <BrowseMarketButton />
      <Group justify="space-between" align="center" gap="sm">
        <Group gap="sm" wrap="nowrap" miw={0}>
          <TypeAvatar typeId={typeId} size="md" />
          <Title order={1} lineClamp={2}>
            {name}
          </Title>
        </Group>
        <Group gap="xs" wrap="nowrap">
          <QuickbarStar typeId={typeId} typeName={name} />
          <Anchor
            component={HoverPrefetchLink}
            href={`/type/${typeId}`}
            size="sm"
          >
            Item info
          </Anchor>
        </Group>
      </Group>

      <Text size="sm" c="dimmed">
        {item.marketPath.join(" / ")}
        {" · "}
        {item.group}
        {" · "}
        {item.category}
        {/* Six decimals: PLEX is far smaller than the default three can show. */}
        {item.volume !== null &&
          ` · ${item.volume.toLocaleString("en", { maximumFractionDigits: 6 })} m³`}
      </Text>

      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm">
        <BestPrice label="Lowest sell" order={bestSell} isLoading={isLoading} />
        <BestPrice label="Highest buy" order={bestBuy} isLoading={isLoading} />
      </SimpleGrid>

      <Tabs
        value={tab}
        onChange={(value) => {
          const next = MARKET_TABS.find((candidate) => candidate === value);
          if (!next) return;
          void setTab(next);
          if (next !== "history") void setHistoryParams(null);
        }}
      >
        <Tabs.List grow>
          <Tabs.Tab
            value="sell"
            rightSection={
              <Badge size="sm" variant="light">
                {isLoading ? "…" : sellOrders.length.toLocaleString()}
              </Badge>
            }
          >
            <TabLabel short="Sell" rest="orders" />
          </Tabs.Tab>
          <Tabs.Tab
            value="buy"
            rightSection={
              <Badge size="sm" variant="light">
                {isLoading ? "…" : buyOrders.length.toLocaleString()}
              </Badge>
            }
          >
            <TabLabel short="Buy" rest="orders" />
          </Tabs.Tab>
          <Tabs.Tab value="history">
            <TabLabel short="Price" rest="history" />
          </Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="sell" pt="md">
          <MarketOrdersDataTable
            orders={sellOrders}
            sortPriceDescending={false}
            isLoading={isLoading}
          />
        </Tabs.Panel>
        <Tabs.Panel value="buy" pt="md">
          <MarketOrdersDataTable
            orders={buyOrders}
            sortPriceDescending={true}
            isLoading={isLoading}
          />
        </Tabs.Panel>
        <Tabs.Panel value="history" pt="md">
          {/* Mounted only while open: it fetches, and a chart can't measure
              its width inside a hidden panel anyway. */}
          {tab === "history" && <MarketPriceHistory typeId={typeId} />}
        </Tabs.Panel>
      </Tabs>

      {item.description && (
        <Stack gap="xs" component="section">
          <Title order={2} size="h4">
            About {name}
          </Title>
          <Text size="sm" style={{ whiteSpace: "pre-line" }}>
            {item.description}
          </Text>
        </Stack>
      )}
    </Stack>
  );
}
