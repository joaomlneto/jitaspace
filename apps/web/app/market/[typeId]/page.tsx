import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { NuqsAdapter } from "nuqs/adapters/react";

import type { MarketItem } from "./page.client";
import { PageSkeleton } from "~/components/PageSkeleton";
import { prisma } from "~/lib/db";
import { stripEveMarkup } from "~/lib/eveMarkup";
import { pageMetadata, resolveTypeImage } from "~/lib/metadata";
import { parsePositiveEntityId } from "~/lib/routeParams";
import { cacheSdeRead } from "~/lib/sdeCache";
import MarketTypePage from "./page.client";

/** A market group's name with its ancestors'; the tree is six levels deep. */
const marketPathSelect = {
  name: true,
  parent: {
    select: {
      name: true,
      parent: {
        select: {
          name: true,
          parent: {
            select: {
              name: true,
              parent: {
                select: { name: true, parent: { select: { name: true } } },
              },
            },
          },
        },
      },
    },
  },
} as const;

interface MarketGroupNode {
  name: string;
  parent?: MarketGroupNode | null;
}

/** A market group's path from the top of the market, as the game shows it. */
function marketPath({ name, parent }: MarketGroupNode): string[] {
  return parent ? [...marketPath(parent), name] : [name];
}

/**
 * The marketable item shared by metadata and the page render. A rejected
 * query is deliberately not caught inside this cache scope, so a database
 * outage cannot become a cached 404.
 */
async function readMarketItem(typeId: number): Promise<MarketItem | null> {
  "use cache";
  cacheSdeRead();

  const type = await prisma.type.findUnique({
    select: {
      name: true,
      description: true,
      volume: true,
      packagedVolume: true,
      marketGroup: { select: marketPathSelect },
      group: { select: { name: true, category: { select: { name: true } } } },
    },
    where: { typeId },
  });

  if (!type?.marketGroup) return null;
  return {
    typeId,
    name: type.name,
    // Plain text with its line breaks: the item page has the formatted one.
    description: type.description
      .split(/<br\s*\/?>|\n/i)
      .map(stripEveMarkup)
      .filter((paragraph) => paragraph !== "")
      .join("\n\n"),
    // What it takes up when hauled, which for a ship is far less than flown.
    volume: type.packagedVolume ?? type.volume,
    group: type.group.name,
    category: type.group.category.name,
    marketPath: marketPath(type.marketGroup),
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ typeId: string }>;
}): Promise<Metadata> {
  const { typeId: rawTypeId } = await params;
  const typeId = parsePositiveEntityId(rawTypeId);
  if (typeId === null) return {};

  // Uncaught, like the page body: this route is cached whole, so a database
  // failure must throw rather than store generic metadata.
  const item = await readMarketItem(typeId);
  if (!item) return {};

  return pageMetadata({
    title: `${item.name} Market`,
    description: `Live buy and sell orders for ${item.name} across New Eden's market hubs.`,
    path: `/market/${typeId}`,
    badge: "Market",
    image: await resolveTypeImage(typeId),
    facts: [
      { label: "Group", value: item.group },
      { label: "Category", value: item.category },
    ],
  });
}

// ISR per item. The server renders only what never changes between SDE
// ingests (what the item is, its metadata and the page's frame); the orders and
// price history are ESI data the browser fetches, so a cached page is never a
// stale market. Without `generateStaticParams` an unlisted id re-renders on
// every request (see apps/web/CLAUDE.md → "ISR for a dynamic `[param]`
// route"), which is what made the per-type route expensive before. The real
// ids live in the database, which `next build` cannot reach in CI, and Cache
// Components rejects an empty list — so this lists one id
// `parsePositiveEntityId` refuses, which prerenders as a 404 without a query.
export function generateStaticParams() {
  return [{ typeId: "0" }];
}

async function PageContent({
  params,
}: Readonly<{
  params: Promise<{ typeId: string }>;
}>) {
  const { typeId: rawTypeId } = await params;
  const typeId = parsePositiveEntityId(rawTypeId);
  if (typeId === null) notFound();

  const item = await readMarketItem(typeId);
  if (!item) notFound();

  // nuqs's React adapter, not the app-wide Next one: the Next adapter reads
  // `useSearchParams()`, which drops this subtree out of the cached render. The
  // React adapter reads the tab and price-history state after hydration.
  return (
    <NuqsAdapter>
      <MarketTypePage item={item} />
    </NuqsAdapter>
  );
}

export default function Page({
  params,
}: Readonly<{
  params: Promise<{ typeId: string }>;
}>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PageContent params={params} />
    </Suspense>
  );
}
