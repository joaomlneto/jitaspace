import { describe, expect, it } from "@jest/globals";

import type { FuzzworkTypeMarketAggregate } from "@jitaspace/hooks";

import type { AugmentedOffer } from "../components/LPStore/pricing";
import {
  buyIskPerLp,
  buyProfit,
  requiredItemsBuyCost,
  requiredItemsSellCost,
  requiredItemsSplitCost,
  rewardBuyValue,
  rewardSellValue,
  rewardSplitValue,
  sellIskPerLp,
  sellProfit,
} from "../components/LPStore/pricing";

// Minimal aggregate where only the buy/sell percentile matters to the pricing
// helpers; the remaining stats are filled with the same value for brevity.
function stats(buy: number, sell: number): FuzzworkTypeMarketAggregate {
  const side = (percentile: number) => ({
    percentile,
    volume: 0,
    weightedAverage: percentile,
    max: percentile,
    stddev: 0,
    median: percentile,
    orderCount: 0,
  });
  return { buy: side(buy), sell: side(sell) };
}

function offer(overrides: Partial<AugmentedOffer> = {}): AugmentedOffer {
  return {
    offerId: 1,
    corporationId: 1,
    typeId: 100,
    quantity: 1,
    akCost: null,
    lpCost: 100,
    iskCost: 50,
    requiredItems: [],
    typeName: "Reward",
    group: undefined,
    corporationName: "Corp",
    marketStats: undefined,
    ...overrides,
  };
}

describe("LP store pricing — reward value accounts for quantity", () => {
  it("prices a single-unit reward at the unit price", () => {
    const o = offer({ quantity: 1, marketStats: stats(1000, 1200) });
    expect(rewardSellValue(o)).toBe(1200);
    expect(rewardBuyValue(o)).toBe(1000);
    expect(rewardSplitValue(o)).toBe(1100);
  });

  it("multiplies the reward value by the quantity granted", () => {
    const o = offer({ quantity: 5000, marketStats: stats(2025, 2100) });
    // The headline bug: a 5000-unit ammo stack must be valued as 5000 × unit,
    // not as a single unit.
    expect(rewardSellValue(o)).toBe(2100 * 5000);
    expect(rewardBuyValue(o)).toBe(2025 * 5000);
    expect(rewardSplitValue(o)).toBe(((2025 + 2100) / 2) * 5000);
  });

  // Fuzzwork sends zeros, not an absent entry, for a type nobody trades.
  it.each([
    ["not loaded", undefined],
    ["without orders", stats(0, 0)],
  ])("returns undefined for a reward %s", (_case, marketStats) => {
    const o = offer({ quantity: 10, marketStats });
    expect(rewardSellValue(o)).toBeUndefined();
    expect(rewardBuyValue(o)).toBeUndefined();
    expect(rewardSplitValue(o)).toBeUndefined();
  });

  it("knows one side of the book without the other", () => {
    const o = offer({ quantity: 2, marketStats: stats(0, 1200) });
    expect(rewardSellValue(o)).toBe(2400);
    expect(rewardBuyValue(o)).toBeUndefined();
    expect(rewardSplitValue(o)).toBeUndefined();
  });
});

describe("LP store pricing — required items priced per-unit × quantity", () => {
  it("sums each required item's price times its quantity", () => {
    const o = offer({
      requiredItems: [
        { typeId: 200, quantity: 2, marketStats: stats(10, 20) },
        { typeId: 300, quantity: 3, marketStats: stats(100, 200) },
      ],
    });
    expect(requiredItemsSellCost(o)).toBe(20 * 2 + 200 * 3);
    expect(requiredItemsBuyCost(o)).toBe(10 * 2 + 100 * 3);
    expect(requiredItemsSplitCost(o)).toBe(15 * 2 + 150 * 3);
  });

  it("costs nothing when no items are required", () => {
    const o = offer({ requiredItems: [] });
    expect(requiredItemsSellCost(o)).toBe(0);
    expect(requiredItemsBuyCost(o)).toBe(0);
    expect(requiredItemsSplitCost(o)).toBe(0);
  });

  it.each([
    ["not loaded", undefined],
    ["without orders", stats(0, 0)],
  ])("does not count a required item %s as free", (_case, marketStats) => {
    const o = offer({
      marketStats: stats(1000, 1200),
      requiredItems: [
        { typeId: 200, quantity: 5, marketStats },
        { typeId: 300, quantity: 1, marketStats: stats(10, 20) },
      ],
    });
    expect(requiredItemsSellCost(o)).toBeUndefined();
    expect(requiredItemsBuyCost(o)).toBeUndefined();
    expect(requiredItemsSplitCost(o)).toBeUndefined();
    expect(sellProfit(o)).toBeUndefined();
    expect(sellIskPerLp(o)).toBeUndefined();
  });
});

describe("LP store pricing — profit and ISK/LP", () => {
  it("computes profit as reward stack value minus ISK cost and required items", () => {
    const o = offer({
      quantity: 5,
      marketStats: stats(1000, 1200),
      requiredItems: [{ typeId: 200, quantity: 2, marketStats: stats(10, 20) }],
    });
    expect(sellProfit(o)).toBe(1200 * 5 - 50 - 20 * 2);
    // The items are bought from sell orders, however the reward is sold.
    expect(buyProfit(o)).toBe(1000 * 5 - 50 - 20 * 2);
  });

  it("turns a multi-unit ammo offer profitable once quantity is applied", () => {
    // Real Caldari Navy shape (offer 3587): 5000× reward, 5500 LP, 5.5M ISK,
    // 5000× base charge required. Pre-fix this evaluated to ~ -1,402 ISK/LP.
    const o = offer({
      quantity: 5000,
      lpCost: 5500,
      iskCost: 5_500_000,
      marketStats: stats(2025, 2100),
      requiredItems: [
        { typeId: 2506, quantity: 5000, marketStats: stats(360, 442) },
      ],
    });
    const expected = (2100 * 5000 - 5_500_000 - 442 * 5000) / 5500;
    expect(sellIskPerLp(o)).toBeCloseTo(expected, 6);
    expect(sellIskPerLp(o)).toBeGreaterThan(0);
  });

  it("computes sell and buy ISK/LP net of ISK cost and required items", () => {
    const o = offer({
      quantity: 1,
      lpCost: 100,
      iskCost: 50,
      marketStats: stats(1000, 1200),
      requiredItems: [{ typeId: 200, quantity: 2, marketStats: stats(10, 20) }],
    });
    expect(sellIskPerLp(o)).toBeCloseTo((1200 - 50 - 20 * 2) / 100, 6);
    expect(buyIskPerLp(o)).toBeCloseTo((1000 - 50 - 20 * 2) / 100, 6);
  });

  it("returns undefined ISK/LP for zero-LP (item-exchange) offers", () => {
    const o = offer({ lpCost: 0, marketStats: stats(1000, 1200) });
    expect(sellIskPerLp(o)).toBeUndefined();
    expect(buyIskPerLp(o)).toBeUndefined();
  });

  it("shows a loss when the ISK cost outweighs the reward", () => {
    const o = offer({ iskCost: 2000, marketStats: stats(1000, 1200) });
    expect(sellProfit(o)).toBe(-800);
    expect(buyProfit(o)).toBe(-1000);
  });

  it("needs no buy orders for the required items", () => {
    const o = offer({
      marketStats: stats(1000, 1200),
      requiredItems: [{ typeId: 200, quantity: 2, marketStats: stats(0, 20) }],
    });
    expect(buyProfit(o)).toBe(1000 - 50 - 20 * 2);
  });

  it("is unknown, not a loss, when the reward has no price", () => {
    const o = offer({ lpCost: 100, iskCost: 50, marketStats: stats(0, 0) });
    expect(sellProfit(o)).toBeUndefined();
    expect(buyProfit(o)).toBeUndefined();
    expect(sellIskPerLp(o)).toBeUndefined();
    expect(buyIskPerLp(o)).toBeUndefined();
  });
});
