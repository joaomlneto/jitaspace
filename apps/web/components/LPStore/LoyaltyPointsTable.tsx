"use client";

import { memo, useMemo } from "react";
import { Group, Stack, Text, Tooltip } from "@mantine/core";

import type { DataTableColumn } from "@jitaspace/datatable";
import { TypeAvatar } from "@jitaspace/eve-components";
import {
  CorporationAvatar,
  EveEntityNameDisplay,
  ISKAmount,
} from "@jitaspace/ui";

import type { LPStoreItemType } from "./itemType";
import type { AugmentedOffer } from "./pricing";
import {
  CategoryAnchor,
  CorporationAnchor,
  GroupAnchor,
  TypeAnchor,
} from "~/components/Anchor";
import { DataTable } from "~/components/DataTable";
import {
  useIskResource,
  useLoyaltyPointsResource,
  useOwnedItemsResource,
} from "./characterResources";
import { personalFilter, useStoredToggle } from "./personalFilter";
import { PersonalFilterSwitch } from "./PersonalFilterSwitch";
import {
  buildMaterialsSellCost,
  buyIskPerLp,
  buyProfit,
  requiredItemsBuyCost,
  requiredItemsSellCost,
  requiredItemsSplitCost,
  rewardBuyValue,
  rewardSellValue,
  rewardSplitValue,
  sellableStack,
  sellIskPerLp,
  sellProfit,
  stackPrice,
  unitPrice,
} from "./pricing";
import { hasEnoughIsk, hasEnoughLp, hasRequiredItems } from "./purchasability";
import { useAugmentedOffers } from "./useAugmentedOffers";

/** Where each "only offers I have the … for" toggle is remembered. */
const STORAGE_KEYS = {
  lp: "jitaspace/lp-store-only-enough-lp",
  isk: "jitaspace/lp-store-only-enough-isk",
  items: "jitaspace/lp-store-only-required-items",
} as const;

interface LoyaltyPointsTableProps {
  corporations: {
    corporationId: number;
    name: string;
  }[];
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

type LpColumn = DataTableColumn<AugmentedOffer>;

// ---------------------------------------------------------------------------
// Shared cell renderers — agnostic signature: (row, value) => ReactNode
// ---------------------------------------------------------------------------

function iskAmountCell(_row: AugmentedOffer, value: unknown) {
  const amount = value as number | undefined;
  if (amount === undefined) return null;
  return <ISKAmount inherit ta="right" amount={amount} />;
}

function iskPerLpCell(_row: AugmentedOffer, value: unknown) {
  const amount = value as number | undefined;
  if (amount === undefined) return null;
  return (
    <Text inherit ta="right">
      {amount.toFixed(0)} ISK/LP
    </Text>
  );
}

function volumeCell(_row: AugmentedOffer, value: unknown) {
  const volume = value as number | undefined;
  if (volume === undefined) return null;
  return <Text ta="right">{volume.toLocaleString()}</Text>;
}

function corporationCell(row: AugmentedOffer) {
  return (
    <Group>
      <Tooltip
        label={
          <EveEntityNameDisplay name={row.corporationName} lineClamp={1} />
        }
        color="dark"
      >
        <Group wrap="nowrap">
          <CorporationAvatar corporationId={row.corporationId} size="sm" />
          <CorporationAnchor corporationId={row.corporationId} target="_blank">
            <EveEntityNameDisplay name={row.corporationName} />
          </CorporationAnchor>
        </Group>
      </Tooltip>
    </Group>
  );
}

function quantityCell(row: AugmentedOffer) {
  return <Text ta="right">{row.quantity.toLocaleString()}</Text>;
}

function unitsLabel(units: number) {
  return `${units.toLocaleString()} ${units === 1 ? "unit" : "units"}`;
}

function itemCell(row: AugmentedOffer) {
  return (
    <Group wrap="nowrap">
      <TypeAvatar typeId={row.typeId} size="sm" />
      {row.quantity !== 1 && <Text size="sm">{row.quantity}</Text>}
      <Stack gap={0}>
        <TypeAnchor typeId={row.typeId} target="_blank">
          <EveEntityNameDisplay span name={row.typeName} size="sm" />
        </TypeAnchor>
        {row.blueprint && (
          <TypeAnchor
            typeId={row.blueprint.product.typeId}
            target="_blank"
            size="xs"
          >
            Builds {unitsLabel(sellableStack(row).quantity)}
          </TypeAnchor>
        )}
      </Stack>
    </Group>
  );
}

function groupCell({ group }: AugmentedOffer) {
  if (!group) return null;
  return (
    <GroupAnchor groupId={group.groupId} target="_blank">
      <EveEntityNameDisplay span name={group.name} size="sm" />
    </GroupAnchor>
  );
}

function categoryCell({ group }: AugmentedOffer) {
  if (!group) return null;
  return (
    <CategoryAnchor categoryId={group.category.categoryId} target="_blank">
      <EveEntityNameDisplay span name={group.category.name} size="sm" />
    </CategoryAnchor>
  );
}

function lpCostCell(row: AugmentedOffer) {
  return (
    <Text inherit ta="right">
      {row.lpCost.toLocaleString()} LP
    </Text>
  );
}

function iskCostCell(row: AugmentedOffer) {
  return <ISKAmount inherit ta="right" amount={row.iskCost} />;
}

function akCostCell(_row: AugmentedOffer, value: unknown) {
  return (
    <Text ta="right">{(value as number | null)?.toLocaleString() ?? ""}</Text>
  );
}

function requiredItemsCell(row: AugmentedOffer) {
  return (
    <Stack gap="xs">
      {row.requiredItems.map(({ quantity, typeId, typeName }) => (
        <Group key={typeId} wrap="nowrap" gap="xs">
          <TypeAvatar typeId={typeId} size="sm" />
          {quantity !== 1 && <Text size="sm">{quantity}</Text>}
          <TypeAnchor typeId={typeId} target="_blank">
            <EveEntityNameDisplay
              span
              name={typeName}
              size="sm"
              lineClamp={1}
            />
          </TypeAnchor>
        </Group>
      ))}
    </Stack>
  );
}

// ---------------------------------------------------------------------------
// Factory: required-items price list columns (4 variants, hidden by default)
// ---------------------------------------------------------------------------

type ItemPricer = (
  item: AugmentedOffer["requiredItems"][number],
) => number | undefined;

function makeRequiredItemsPriceColumn(
  id: string,
  header: string,
  getPrice: ItemPricer,
): LpColumn {
  return {
    id,
    header,
    accessor: "requiredItems",
    sortable: false,
    defaultVisible: false,
    cell: (row) => (
      <Stack gap="xs">
        {row.requiredItems.map((item) => {
          const price = getPrice(item);
          return (
            <Group key={item.typeId} wrap="nowrap" justify="space-between">
              <TypeAvatar typeId={item.typeId} size="sm" />
              {price !== undefined && <ISKAmount inherit amount={price} />}
            </Group>
          );
        })}
      </Stack>
    ),
  };
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export const LoyaltyPointsTable = memo(
  ({ corporations, types, offers }: LoyaltyPointsTableProps) => {
    const augmentedOffers = useAugmentedOffers({
      corporations,
      types,
      offers,
    });

    // Each piece of the character's data is fetched only while its toggle is
    // on: the asset walk alone can be dozens of ESI pages, and most visitors
    // just browse.
    const [lpOn, setLpOn] = useStoredToggle(STORAGE_KEYS.lp);
    const [iskOn, setIskOn] = useStoredToggle(STORAGE_KEYS.isk);
    const [itemsOn, setItemsOn] = useStoredToggle(STORAGE_KEYS.items);
    const lpFilter = personalFilter(
      lpOn,
      setLpOn,
      useLoyaltyPointsResource(lpOn),
    );
    const iskFilter = personalFilter(iskOn, setIskOn, useIskResource(iskOn));
    const itemsFilter = personalFilter(
      itemsOn,
      setItemsOn,
      useOwnedItemsResource(itemsOn),
    );
    // With a filter on, show skeleton rows while its data loads rather than
    // every offer, most of which may be about to be filtered away.
    const awaitingFilterData =
      lpFilter.awaiting || iskFilter.awaiting || itemsFilter.awaiting;
    const loyaltyPoints = lpFilter.value;
    const isk = iskFilter.value;
    const ownedQuantities = itemsFilter.value;
    const anyFilterActive =
      loyaltyPoints !== undefined ||
      isk !== undefined ||
      ownedQuantities !== undefined;
    const rows = useMemo(
      () =>
        anyFilterActive
          ? augmentedOffers.filter(
              (offer) =>
                (loyaltyPoints === undefined ||
                  hasEnoughLp(offer, loyaltyPoints)) &&
                (isk === undefined || hasEnoughIsk(offer, isk)) &&
                (ownedQuantities === undefined ||
                  hasRequiredItems(offer, ownedQuantities)),
            )
          : augmentedOffers,
      [augmentedOffers, anyFilterActive, loyaltyPoints, isk, ownedQuantities],
    );

    const showCorporation = corporations.length > 1;
    const showAkCost = offers.some((offer) => !!offer.akCost);
    const showBuildMaterials = augmentedOffers.some(
      (offer) => !!offer.blueprint,
    );

    const columns = useMemo<LpColumn[]>(
      () => [
        {
          id: "id",
          header: "Offer ID",
          accessor: "offerId",
          sortable: true,
          defaultVisible: false,
        },
        {
          id: "corporationId",
          header: "Corporation",
          // accessor returns the name so search, sort and filter work by name
          accessor: (row) => row.corporationName ?? "",
          sortable: true,
          filter: { type: "select" },
          defaultVisible: showCorporation,
          cell: corporationCell,
        },
        {
          id: "quantity",
          header: "Quantity",
          accessor: "quantity",
          sortable: true,
          defaultVisible: false,
          align: "right",
          cell: quantityCell,
        },
        {
          id: "typeId",
          header: "Item",
          // accessor returns the name so search, sort and filter work by name
          accessor: (row) => row.typeName ?? "",
          sortable: true,
          filter: { type: "select" },
          cell: itemCell,
        },
        {
          id: "group",
          header: "Group",
          accessor: (row) => row.group?.name ?? "",
          sortable: true,
          filter: { type: "multi-select" },
          cell: groupCell,
        },
        {
          id: "category",
          header: "Category",
          accessor: (row) => row.group?.category.name ?? "",
          sortable: true,
          filter: { type: "multi-select" },
          cell: categoryCell,
        },
        {
          id: "lpCost",
          header: "LP Cost",
          accessor: "lpCost",
          sortable: true,
          filter: { type: "range", min: 0 },
          align: "right",
          cell: lpCostCell,
        },
        {
          id: "iskCost",
          header: "ISK Cost",
          accessor: "iskCost",
          sortable: true,
          filter: { type: "range", min: 0 },
          align: "right",
          cell: iskCostCell,
        },
        {
          id: "akCost",
          header: "AK Cost",
          accessor: "akCost",
          sortable: true,
          filter: { type: "range", min: 0 },
          defaultVisible: showAkCost,
          align: "right",
          cell: akCostCell,
        },
        {
          id: "requiredItems",
          header: "Required Items",
          accessor: "requiredItems",
          sortable: false,
          cell: requiredItemsCell,
        },
        makeRequiredItemsPriceColumn(
          "reqitems5pbuydetailsunit",
          "Required Items Jita 5% Buy Unit Prices",
          (item) => unitPrice(item.marketStats, "buy"),
        ),
        makeRequiredItemsPriceColumn(
          "reqitems5pbuydetailstotal",
          "Required Items Jita 5% Buy Prices for Quantities",
          (item) => stackPrice(item, "buy"),
        ),
        makeRequiredItemsPriceColumn(
          "reqitems5pselldetails",
          "Required Items Jita 5% Sell Unit Prices",
          (item) => unitPrice(item.marketStats, "sell"),
        ),
        makeRequiredItemsPriceColumn(
          "reqitems5pselldetailstotal",
          "Required Items Jita 5% Sell Prices for Quantities",
          (item) => stackPrice(item, "sell"),
        ),
        {
          id: "jita5psell",
          header: "Jita 5% Sell Price",
          accessor: rewardSellValue,
          sortable: true,
          defaultVisible: false,
          align: "right",
          cell: iskAmountCell,
        },
        {
          id: "jitaSellVolume",
          header: "Jita Sell Volume",
          accessor: (row) => sellableStack(row).marketStats?.sell.volume,
          sortable: true,
          align: "right",
          cell: volumeCell,
        },
        {
          id: "reqitemsjita5psell",
          header: "Required Items Jita 5% Sell",
          accessor: requiredItemsSellCost,
          sortable: true,
          align: "right",
          cell: iskAmountCell,
        },
        {
          id: "buildmaterialsjita5psell",
          header: "Build Materials Jita 5% Sell",
          accessor: buildMaterialsSellCost,
          sortable: true,
          defaultVisible: showBuildMaterials,
          align: "right",
          cell: iskAmountCell,
        },
        {
          id: "jita5psellprofit",
          header: "Jita 5% Sell Profit",
          accessor: sellProfit,
          sortable: true,
          defaultVisible: false,
          align: "right",
          cell: iskAmountCell,
        },
        {
          id: "jita5psellisklp",
          header: "Jita 5% Sell ISK/LP",
          accessor: sellIskPerLp,
          sortable: true,
          align: "right",
          cell: iskPerLpCell,
        },
        {
          id: "jita5pbuy",
          header: "Jita 5% Buy Price",
          accessor: rewardBuyValue,
          sortable: true,
          defaultVisible: false,
          align: "right",
          cell: iskAmountCell,
        },
        {
          id: "jitaBuyVolume",
          header: "Jita Buy Volume",
          accessor: (row) => sellableStack(row).marketStats?.buy.volume,
          sortable: true,
          align: "right",
          cell: volumeCell,
        },
        {
          id: "reqitemsjita5pbuy",
          header: "Required Items Jita 5% Buy",
          accessor: requiredItemsBuyCost,
          sortable: true,
          defaultVisible: false,
          align: "right",
          cell: iskAmountCell,
        },
        {
          id: "jita5pbuyprofit",
          header: "Jita 5% Buy Profit",
          accessor: buyProfit,
          sortable: true,
          defaultVisible: false,
          align: "right",
          cell: iskAmountCell,
        },
        {
          id: "jita5pbuyisklp",
          header: "Jita 5% Buy ISK/LP",
          accessor: buyIskPerLp,
          sortable: true,
          align: "right",
          cell: iskPerLpCell,
        },
        {
          id: "jitasplit",
          header: "Jita Split",
          accessor: rewardSplitValue,
          sortable: true,
          defaultVisible: false,
          align: "right",
          cell: iskAmountCell,
        },
        {
          id: "reqitemsjitasplit",
          header: "Required Items Jita 5% Split",
          accessor: requiredItemsSplitCost,
          sortable: true,
          defaultVisible: false,
          align: "right",
          cell: iskAmountCell,
        },
      ],
      [showCorporation, showAkCost, showBuildMaterials],
    );

    return (
      <Stack gap="sm">
        <Group align="flex-start" gap="lg">
          <PersonalFilterSwitch
            label="Only offers I have the LP for"
            description={
              showAkCost
                ? "AK costs aren't checked: ESI doesn't report AK balances"
                : undefined
            }
            {...lpFilter.switchProps}
          />
          <PersonalFilterSwitch
            label="Only offers I have the ISK for"
            {...iskFilter.switchProps}
          />
          <PersonalFilterSwitch
            label="Only offers I have the items for"
            description="Counted anywhere in your assets"
            {...itemsFilter.switchProps}
          />
        </Group>
        <DataTable
          data={rows}
          isLoading={awaitingFilterData}
          emptyText={
            anyFilterActive ? "No offers pass the filters above." : undefined
          }
          columns={columns}
          withPagination
          defaultPageSize={25}
          withGlobalFilter
          withColumnVisibility
          initialSort={{ columnId: "id", direction: "desc" }}
          // An offer id is only unique within one corporation's store: most
          // offers appear in several, and /lp-store/all lists every store.
          rowId={(row) => `${row.corporationId}:${row.offerId}`}
          verticalSpacing="xs"
          withTableBorder
          highlightOnHover
          striped
        />
      </Stack>
    );
  },
);
LoyaltyPointsTable.displayName = "LoyaltyPointsTable";
