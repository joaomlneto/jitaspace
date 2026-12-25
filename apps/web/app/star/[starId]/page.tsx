import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";

import type { StarInfo } from "./page.client";
import { PageSkeleton } from "~/components/PageSkeleton";
import { prisma } from "~/lib/db";
import { pageMetadata, resolveTypeImage } from "~/lib/metadata";
import { parsePositiveEntityId } from "~/lib/routeParams";
import { cacheSdeRead } from "~/lib/sdeCache";
import {
  starName,
  systemLocationSelect,
  toSystemLocation,
} from "~/lib/systemLocation";
import PageClient from "./page.client";

/** ESI's year, which is how it reports a star's age. */
const SECONDS_PER_YEAR = 31_557_600;

/**
 * Uncaught on purpose: this route is cached whole, so a database failure must
 * throw rather than store a 404. `null` is a star that does not exist.
 */
async function readStar(starId: number): Promise<StarInfo | null> {
  "use cache";
  cacheSdeRead();

  const star = await prisma.star.findUnique({
    select: {
      typeId: true,
      type: { select: { name: true } },
      age: true,
      luminosity: true,
      radius: true,
      spectralClass: true,
      temperature: true,
      solarSystem: {
        select: {
          ...systemLocationSelect,
          Planet: {
            select: { planetId: true, name: true },
            where: { isDeleted: false },
            orderBy: [{ celestialIndex: "asc" }, { planetId: "asc" }],
          },
        },
      },
    },
    where: { starId },
  });
  if (!star) return null;

  // BigInt and Decimal columns cannot be props, so each becomes a number.
  return {
    name: starName(star.solarSystem.name),
    type: { id: star.typeId, name: star.type.name },
    system: toSystemLocation(star.solarSystem),
    // The SDE stores the age in seconds.
    ageYears: Number(star.age) / SECONDS_PER_YEAR,
    luminosity: Number(star.luminosity),
    radius: Number(star.radius),
    spectralClass: star.spectralClass,
    temperature: Number(star.temperature),
    planets: star.solarSystem.Planet.map(({ planetId, name }) => ({
      id: planetId,
      name,
    })),
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ starId: string }>;
}): Promise<Metadata> {
  const { starId } = await params;
  const id = parsePositiveEntityId(starId);
  if (id === null) return {};
  const star = await readStar(id);
  if (!star) return {};

  const system = star.system.name;

  const classPhrase = star.spectralClass ? `${star.spectralClass} class ` : "";
  const atCentreOf = system
    ? ` at the centre of the ${system} solar system`
    : "";

  return pageMetadata({
    title: star.name,
    description: `${star.name} is a ${classPhrase}star${atCentreOf} in EVE Online.`,
    path: `/star/${id}`,
    badge: "Star",
    image: await resolveTypeImage(star.type.id),
    facts: [
      ...(star.spectralClass
        ? [{ label: "Spectral Class", value: star.spectralClass }]
        : []),
      { label: "Temperature", value: `${star.temperature} K` },
      ...(system ? [{ label: "System", value: system }] : []),
    ],
  });
}

// ISR per star, like `/planet/[planetId]`: `next build` cannot reach the
// database in CI and Cache Components rejects an empty list, so this lists one
// id `parsePositiveEntityId` refuses, which prerenders as a 404 without a query.
export function generateStaticParams() {
  return [{ starId: "0" }];
}

async function PageContent({
  params,
}: Readonly<{
  params: Promise<{ starId: string }>;
}>) {
  const { starId } = await params;
  const id = parsePositiveEntityId(starId);
  if (id === null) notFound();
  const star = await readStar(id);
  if (!star) notFound();

  return <PageClient star={star} />;
}

export default function Page({
  params,
}: Readonly<{
  params: Promise<{ starId: string }>;
}>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PageContent params={params} />
    </Suspense>
  );
}
