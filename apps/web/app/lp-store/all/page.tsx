import { cacheLife } from "next/cache";

import type { LPStoreAllPageProps } from "./page.client";
import { LP_STORE_ITEM_TYPE_SELECT } from "~/components/LPStore/itemType";
import { prisma } from "~/lib/db";
import { pageMetadata } from "~/lib/metadata";
import { collectLpStoreOfferTypeIds } from "./collectTypeIds";
import LPStoreAllPage from "./page.client";

export const metadata = pageMetadata({
  title: "All EVE Online LP Store Offers by ISK per LP",
  description:
    "Compare every Loyalty Point store offer from every NPC corporation in EVE Online: LP and ISK cost, required items, Jita prices, profit and ISK per LP.",
  path: "/lp-store/all",
  badge: "Loyalty Points",
});

export default async function Page() {
  "use cache";
  cacheLife("days");
  // Deliberately uncaught. A catch here — inside the `"use cache"` scope —
  // would make `notFound()` a *successful* render that Next stores and serves
  // for the whole `cacheLife` window. Throwing writes nothing to the cache, so
  // the route recovers as soon as the database does. See CLAUDE.md → "Never
  // catch a database error inside a `"use cache"` scope".
  const corporationIds = (
    await prisma.loyaltyStoreOffer.groupBy({
      by: ["corporationId"],
      where: { isDeleted: false },
    })
  ).map(({ corporationId }) => corporationId);

  const corporations: LPStoreAllPageProps["corporations"] =
    await prisma.corporation.findMany({
      select: {
        corporationId: true,
        name: true,
      },
      where: {
        corporationId: { in: corporationIds },
      },
    });

  const offersWithoutRequiredItems = await prisma.loyaltyStoreOffer.findMany({
    select: {
      offerId: true,
      corporationId: true,
      typeId: true,
      quantity: true,
      akCost: true,
      lpCost: true,
      iskCost: true,
    },
    // Rows stay when CCP withdraws an offer, marked deleted by the scrape.
    where: { isDeleted: false },
  });

  const requiredItems = await prisma.loyaltyStoreOfferRequiredItem.findMany({
    select: {
      typeId: true,
      quantity: true,
      offerId: true,
      corporationId: true,
    },
    where: { isDeleted: false },
  });

  const offers: LPStoreAllPageProps["offers"] = offersWithoutRequiredItems.map(
    (offer) => ({
      ...offer,
      requiredItems: requiredItems.filter(
        (item) =>
          item.offerId === offer.offerId &&
          item.corporationId === offer.corporationId,
      ),
      iskCost: Number(offer.iskCost),
      lpCost: Number(offer.lpCost),
    }),
  );

  const typeIds = collectLpStoreOfferTypeIds(
    offersWithoutRequiredItems,
    requiredItems,
  );

  const types: LPStoreAllPageProps["types"] = await prisma.type.findMany({
    select: LP_STORE_ITEM_TYPE_SELECT,
    where: {
      typeId: {
        in: typeIds,
      },
    },
  });
  return (
    <LPStoreAllPage corporations={corporations} offers={offers} types={types} />
  );
}
