import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";

import type { PlanetInfo } from "./page.client";
import { PageSkeleton } from "~/components/PageSkeleton";
import { prisma } from "~/lib/db";
import { formatDecimal, formatInteger } from "~/lib/format";
import { pageMetadata, resolveTypeImage } from "~/lib/metadata";
import { parsePositiveEntityId } from "~/lib/routeParams";
import { cacheSdeRead } from "~/lib/sdeCache";
import { systemLocationSelect, toSystemLocation } from "~/lib/systemLocation";
import PageClient from "./page.client";

const METERS_PER_AU = 149_597_870_700;
const SECONDS_PER_DAY = 86_400;

/**
 * Uncaught on purpose: this route is cached whole, so a database failure must
 * throw rather than store a 404 (see "Never catch a database error inside a
 * `"use cache"` scope" in CLAUDE.md). `null` is a planet that genuinely does
 * not exist.
 */
async function readPlanet(planetId: number): Promise<PlanetInfo | null> {
  "use cache";
  cacheSdeRead();

  const planet = await prisma.planet.findUnique({
    select: {
      name: true,
      typeId: true,
      type: { select: { name: true } },
      solarSystem: { select: systemLocationSelect },
      temperature: true,
      radius: true,
      surfaceGravity: true,
      escapeVelocity: true,
      orbitRadius: true,
      orbitPeriod: true,
      positionX: true,
      positionY: true,
      positionZ: true,
      _count: {
        select: {
          moons: { where: { isDeleted: false } },
          asteroidBelts: { where: { isDeleted: false } },
        },
      },
    },
    where: { planetId },
  });
  if (!planet) return null;

  // The SDE measures in metres, seconds and kelvin.
  const measurement = (
    label: string,
    value: number | null,
    format: (value: number) => string,
  ) => (value === null ? [] : [{ label, value: format(value) }]);
  const { positionX, positionY, positionZ } = planet;

  return {
    name: planet.name,
    type: { id: planet.typeId, name: planet.type.name },
    system: toSystemLocation(planet.solarSystem),
    moonCount: planet._count.moons,
    beltCount: planet._count.asteroidBelts,
    measurements: [
      ...measurement(
        "Temperature",
        planet.temperature,
        (kelvin) => `${formatInteger(Math.round(kelvin))} K`,
      ),
      ...measurement(
        "Radius",
        planet.radius,
        (metres) => `${formatInteger(Math.round(metres / 1000))} km`,
      ),
      ...measurement(
        "Surface Gravity",
        planet.surfaceGravity,
        (gravity) => `${formatDecimal(gravity)} m/s²`,
      ),
      ...measurement(
        "Escape Velocity",
        planet.escapeVelocity,
        (velocity) => `${formatDecimal(velocity / 1000)} km/s`,
      ),
      ...measurement(
        "Orbit Radius",
        planet.orbitRadius,
        (metres) => `${(metres / METERS_PER_AU).toFixed(2)} AU`,
      ),
      ...measurement(
        "Orbit Period",
        planet.orbitPeriod,
        (seconds) => `${formatDecimal(seconds / SECONDS_PER_DAY)} days`,
      ),
    ],
    position:
      positionX !== null && positionY !== null && positionZ !== null
        ? [positionX, positionY, positionZ]
        : null,
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ planetId: string }>;
}): Promise<Metadata> {
  const { planetId } = await params;
  const id = parsePositiveEntityId(planetId);
  if (id === null) return {};

  // Uncaught, like the page body: a database failure must throw rather than
  // store generic metadata. It shares `readPlanet` with the page, so both
  // resolve to one cache entry.
  const planet = await readPlanet(id);
  if (!planet) return {};

  const kind = planet.type.name;
  const system = planet.system.name;

  const kindPhrase = kind ? ` ${kind}` : " planet";
  const inSystem = system ? ` in the ${system} solar system` : "";

  return pageMetadata({
    title: planet.name,
    description: `${planet.name} is a${kindPhrase}${inSystem} of EVE Online.`,
    path: `/planet/${id}`,
    badge: "Planet",
    image: await resolveTypeImage(planet.type.id),
    facts: [
      ...(kind ? [{ label: "Type", value: kind }] : []),
      ...(system ? [{ label: "System", value: system }] : []),
      ...(planet.moonCount
        ? [{ label: "Moons", value: String(planet.moonCount) }]
        : []),
    ],
  });
}

// ISR per planet: without `generateStaticParams` an unlisted id re-renders on
// every request (see apps/web/CLAUDE.md → "ISR for a dynamic `[param]`
// route"). The real ids live in the database, which `next build` cannot reach
// in CI, and Cache Components rejects an empty list — so this lists one id
// `parsePositiveEntityId` refuses, which prerenders as a 404 without a query.
export function generateStaticParams() {
  return [{ planetId: "0" }];
}

async function PageContent({
  params,
}: Readonly<{
  params: Promise<{ planetId: string }>;
}>) {
  const { planetId } = await params;
  const id = parsePositiveEntityId(planetId);
  if (id === null) notFound();

  // The same cached read as the metadata, so an id with no planet is a stored
  // 404 rather than a stored empty page.
  const planet = await readPlanet(id);
  if (!planet) notFound();

  return <PageClient planet={planet} />;
}

export default function Page({
  params,
}: Readonly<{
  params: Promise<{ planetId: string }>;
}>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PageContent params={params} />
    </Suspense>
  );
}
