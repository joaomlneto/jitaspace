import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";

import { PageSkeleton } from "~/components/PageSkeleton";
import { pageMetadata } from "~/lib/metadata";
import { getTravelPageData } from "./data";
import { travelRouteMetadata } from "./metadata";
import TravelPage from "./page.client";

export async function generateMetadata({
  params,
}: Readonly<{
  params: Promise<{ waypoints?: string[] }>;
}>): Promise<Metadata> {
  const { waypoints } = await params;
  // Same degradation as the page below: a failed read renders the planner
  // without its route, so describe it as the planner. This route renders per
  // request, so nothing is stored either way.
  let names: string[] = [];
  try {
    const { solarSystems, initialWaypoints } =
      await getTravelPageData(waypoints);
    names = initialWaypoints.flatMap((id) => {
      const name = solarSystems[id]?.name;
      return name === undefined ? [] : [name];
    });
  } catch {
    names = [];
  }
  return pageMetadata(travelRouteMetadata(names));
}

async function PageContent({
  params,
}: Readonly<{
  params: Promise<{ waypoints?: string[] }>;
}>) {
  const { waypoints } = await params;

  let travelData: Awaited<ReturnType<typeof getTravelPageData>>;
  try {
    travelData = await getTravelPageData(waypoints);
  } catch {
    notFound();
  }

  return (
    <TravelPage
      initialWaypoints={travelData.initialWaypoints}
      solarSystems={travelData.solarSystems}
    />
  );
}

export default function Page({
  params,
}: Readonly<{
  params: Promise<{ waypoints?: string[] }>;
}>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PageContent params={params} />
    </Suspense>
  );
}
