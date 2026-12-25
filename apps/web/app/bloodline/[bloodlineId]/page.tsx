import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";

import type { BloodlineInfo } from "./page.client";
import { PageSkeleton } from "~/components/PageSkeleton";
import { prisma } from "~/lib/db";
import { pageMetadata, resolveTypeImage, toDescription } from "~/lib/metadata";
import { parsePositiveEntityId } from "~/lib/routeParams";
import { cacheSdeRead } from "~/lib/sdeCache";
import PageClient from "./page.client";

/**
 * Uncaught on purpose: this route is cached whole, so a database failure must
 * throw rather than store a 404. `null` is a bloodline that does not exist.
 */
async function readBloodline(
  bloodlineId: number,
): Promise<BloodlineInfo | null> {
  "use cache";
  cacheSdeRead();

  const bloodline = await prisma.bloodline.findUnique({
    select: {
      name: true,
      description: true,
      corporationId: true,
      corporation: { select: { name: true } },
      raceId: true,
      race: { select: { name: true, factionId: true } },
      shipType: { select: { typeId: true, name: true } },
      charisma: true,
      intelligence: true,
      memory: true,
      perception: true,
      willpower: true,
    },
    where: { bloodlineId },
  });
  if (!bloodline) return null;

  const { corporation, race, shipType } = bloodline;
  return {
    name: bloodline.name,
    description: bloodline.description,
    corporation: { id: bloodline.corporationId, name: corporation.name },
    race: { id: bloodline.raceId, name: race.name, factionId: race.factionId },
    ship: shipType && { id: shipType.typeId, name: shipType.name },
    attributes: {
      charisma: bloodline.charisma,
      intelligence: bloodline.intelligence,
      memory: bloodline.memory,
      perception: bloodline.perception,
      willpower: bloodline.willpower,
    },
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ bloodlineId: string }>;
}): Promise<Metadata> {
  const { bloodlineId } = await params;
  const id = parsePositiveEntityId(bloodlineId);
  if (id === null) return {};
  const bloodline = await readBloodline(id);
  if (!bloodline) return {};

  return pageMetadata({
    title: bloodline.name,
    description: toDescription(
      bloodline.description,
      `The ${bloodline.name} bloodline in EVE Online.`,
    ),
    path: `/bloodline/${id}`,
    badge: "Bloodline",
    image: await resolveTypeImage(bloodline.ship?.id),
    facts: [
      { label: "Race", value: bloodline.race.name },
      { label: "Corporation", value: bloodline.corporation.name },
    ],
  });
}

// ISR per bloodline, like `/planet/[planetId]`: `next build` cannot reach the
// database in CI and Cache Components rejects an empty list, so this lists one
// id `parsePositiveEntityId` refuses, which prerenders as a 404 without a query.
export function generateStaticParams() {
  return [{ bloodlineId: "0" }];
}

async function PageContent({
  params,
}: Readonly<{
  params: Promise<{ bloodlineId: string }>;
}>) {
  const { bloodlineId } = await params;
  const id = parsePositiveEntityId(bloodlineId);
  if (id === null) notFound();
  const bloodline = await readBloodline(id);
  if (!bloodline) notFound();

  return <PageClient bloodline={bloodline} />;
}

export default function Page({
  params,
}: Readonly<{
  params: Promise<{ bloodlineId: string }>;
}>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PageContent params={params} />
    </Suspense>
  );
}
