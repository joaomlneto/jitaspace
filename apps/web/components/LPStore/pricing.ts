import type { FuzzworkTypeMarketAggregate } from "@jitaspace/hooks";

import type { LPStoreItemType } from "./itemType";

/**
 * An LP store offer augmented with Jita market aggregates for its reward item
 * and each of its required items.
 */
export interface AugmentedOffer {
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
    // Display-only, resolved on the server and threaded through by the table so
    // required-item names render without per-row name hooks. The pricing helpers
    // below never read it, so it is optional for non-display callers.
    typeName?: string;
    marketStats?: FuzzworkTypeMarketAggregate;
  }[];
  typeName: string | undefined;
  /** The reward item's inventory group, with its category. */
  group: LPStoreItemType["group"] | undefined;
  corporationName: string | undefined;
  marketStats?: FuzzworkTypeMarketAggregate;
  /** What one run builds, when the reward is a blueprint. */
  blueprint?: {
    product: MarketStack & { typeId: number; name: string };
    materials: (MarketStack & { typeId: number })[];
  };
}

/** Some units of a type, with what that type trades for. */
interface MarketStack {
  quantity: number;
  marketStats?: FuzzworkTypeMarketAggregate;
}

// ---------------------------------------------------------------------------
// Unknown prices
//
// Fuzzwork answers for every type it is asked about, with zeros when nobody is
// buying or selling it. A zero is therefore "no price", not "worth nothing":
// counting it as 0 ISK showed every unpriced reward as a loss, and every
// unpriced required item as free. An amount that needs a missing price is
// `undefined`, which the table renders as a blank cell and sorts last.
// ---------------------------------------------------------------------------

type OrderSide = "buy" | "sell";

/** What one unit goes for on that side of the book, if anyone is trading it. */
export function unitPrice(
  marketStats: FuzzworkTypeMarketAggregate | undefined,
  side: OrderSide,
): number | undefined {
  const price = marketStats?.[side].percentile;
  return price !== undefined && price > 0 ? price : undefined;
}

/** What a stack of `quantity` units goes for on that side of the book. */
export function stackPrice(
  stack: MarketStack,
  side: OrderSide,
): number | undefined {
  const price = unitPrice(stack.marketStats, side);
  return price === undefined ? undefined : price * stack.quantity;
}

/** Halfway between two amounts, unknown when either is. */
function midpoint(
  a: number | undefined,
  b: number | undefined,
): number | undefined {
  return a === undefined || b === undefined ? undefined : (a + b) / 2;
}

// ---------------------------------------------------------------------------
// Reward value
//
// An offer grants `quantity` units of the reward item, so the value of what you
// receive is the per-unit Jita price times the quantity. Forgetting to multiply
// by the quantity made every multi-unit offer — most notably ammunition, which
// is sold in lots of up to 5000 — look like a guaranteed loss, because the
// required items WERE priced per-unit × quantity while the reward was counted as
// a single unit.
//
// Blueprints from LP stores are copies, which cannot be sold on the market, so
// a blueprint is worth what it builds. The `quantity` of a blueprint offer is
// its number of runs.
// ---------------------------------------------------------------------------

/** What the offer gives you to sell: its reward, or what the blueprint builds. */
export function sellableStack(offer: AugmentedOffer): MarketStack {
  if (!offer.blueprint) return offer;
  const { quantity, marketStats } = offer.blueprint.product;
  return { quantity: offer.quantity * quantity, marketStats };
}

export function rewardSellValue(offer: AugmentedOffer): number | undefined {
  return stackPrice(sellableStack(offer), "sell");
}

export function rewardBuyValue(offer: AugmentedOffer): number | undefined {
  return stackPrice(sellableStack(offer), "buy");
}

export function rewardSplitValue(offer: AugmentedOffer): number | undefined {
  return midpoint(rewardBuyValue(offer), rewardSellValue(offer));
}

// ---------------------------------------------------------------------------
// Required-items cost — the market value of the items you must hand in, each
// priced per-unit × quantity. Unknown when any of them has no price, and 0 when
// the offer asks for none.
// ---------------------------------------------------------------------------

function itemsCost(items: MarketStack[], side: OrderSide): number | undefined {
  let total = 0;
  for (const item of items) {
    const price = stackPrice(item, side);
    if (price === undefined) return undefined;
    total += price;
  }
  return total;
}

export function requiredItemsSellCost(
  offer: AugmentedOffer,
): number | undefined {
  return itemsCost(offer.requiredItems, "sell");
}

export function requiredItemsBuyCost(
  offer: AugmentedOffer,
): number | undefined {
  return itemsCost(offer.requiredItems, "buy");
}

export function requiredItemsSplitCost(
  offer: AugmentedOffer,
): number | undefined {
  return midpoint(requiredItemsBuyCost(offer), requiredItemsSellCost(offer));
}

// ---------------------------------------------------------------------------
// Build materials — what every run of a blueprint reward uses up, without
// material efficiency, which LP store blueprints have none of. 0 for any other
// reward. The fee for the industry job is not counted: it depends on where the
// job runs.
// ---------------------------------------------------------------------------

export function buildMaterialsSellCost(
  offer: AugmentedOffer,
): number | undefined {
  const perRun = itemsCost(offer.blueprint?.materials ?? [], "sell");
  return perRun === undefined ? undefined : perRun * offer.quantity;
}

// ---------------------------------------------------------------------------
// Profit — reward value minus the ISK cost, the required items and the build
// materials. "Sell" and "buy" say how the reward is sold: listed at the sell
// price, or straight to the buy orders. The items and materials are bought at
// the sell price either way, since that is what having them now costs; pricing
// them at buy orders assumed the player waits for their own buy orders to fill,
// and showed offers that lose money as profitable.
// ---------------------------------------------------------------------------

function profit(
  offer: AugmentedOffer,
  rewardValue: number | undefined,
): number | undefined {
  const requiredItems = requiredItemsSellCost(offer);
  const buildMaterials = buildMaterialsSellCost(offer);
  return rewardValue === undefined ||
    requiredItems === undefined ||
    buildMaterials === undefined
    ? undefined
    : rewardValue - offer.iskCost - requiredItems - buildMaterials;
}

export function sellProfit(offer: AugmentedOffer): number | undefined {
  return profit(offer, rewardSellValue(offer));
}

export function buyProfit(offer: AugmentedOffer): number | undefined {
  return profit(offer, rewardBuyValue(offer));
}

// ---------------------------------------------------------------------------
// ISK per loyalty point — the profit divided by the LP spent. Unknown when the
// profit is, and for offers with no LP cost (e.g. item-exchange offers), so the
// column stays blank instead of dividing by zero into Infinity.
// ---------------------------------------------------------------------------

function iskPerLp(
  offer: AugmentedOffer,
  profit: number | undefined,
): number | undefined {
  return offer.lpCost <= 0 || profit === undefined
    ? undefined
    : profit / offer.lpCost;
}

export function sellIskPerLp(offer: AugmentedOffer): number | undefined {
  return iskPerLp(offer, sellProfit(offer));
}

export function buyIskPerLp(offer: AugmentedOffer): number | undefined {
  return iskPerLp(offer, buyProfit(offer));
}
