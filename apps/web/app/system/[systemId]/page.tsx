import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";

import { formatSecurityStatus } from "@jitaspace/utils";

import type { SolarSystemSdeInfo } from "./types";
import { PageSkeleton } from "~/components/PageSkeleton";
import { prisma } from "~/lib/db";
import { systemFactionId } from "~/lib/factionTerritory";
import { pageMetadata, withArticle } from "~/lib/metadata";
import { parsePositiveEntityId } from "~/lib/routeParams";
import { cacheSdeRead } from "~/lib/sdeCache";
import { starName } from "~/lib/systemLocation";
import PageClient from "./page.client";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ systemId: string }>;
}): Promise<Metadata> {
  const { systemId } = await params;
  const id = parsePositiveEntityId(systemId);
  if (id === null) return {};
  // Uncaught, like the page body: this page is cached whole, so a failed query
  // must throw rather than store generic metadata.
  const system = await readSolarSystemPageData(id);
  if (!system) return {};
  const { securityStatus, constellation, region } = system.sde;

  // EVE rounds security to one decimal everywhere it's displayed. Null-sec keeps
  // its negative value here, which `formatSecurityStatus` would show as 0.0.
  const security =
    securityStatus > 0
      ? formatSecurityStatus(securityStatus)
      : securityStatus.toFixed(1);
  const inRegion = region ? ` in ${withArticle(region.name)} region` : "";

  return pageMetadata({
    title: system.name,
    description: `${system.name} is a ${security} security solar system${inRegion} of EVE Online. Browse its stations, planets, and market activity.`,
    path: `/system/${id}`,
    badge: "Solar System",
    facts: [
      { label: "Security", value: security },
      ...(region ? [{ label: "Region", value: region.name }] : []),
      { label: "Constellation", value: constellation.name },
    ],
  });
}

// ISR per system. The server renders the system's SDE half; everything live
// (sovereignty, jumps, kills, incursions, faction warfare) is ESI data the
// browser fetches, so a cached page is never a stale system. Without
// `generateStaticParams` an unlisted id re-renders on every request (see
// apps/web/CLAUDE.md → "ISR for a dynamic `[param]` route"). The real ids live
// in the database, which `next build` cannot reach in CI, and Cache Components
// rejects an empty list — so this lists one id `parsePositiveEntityId`
// refuses, which prerenders as a 404 without a query.
export function generateStaticParams() {
  return [{ systemId: "0" }];
}

interface SolarSystemPageData {
  name: string;
  sde: SolarSystemSdeInfo;
}

/**
 * Read the system identity and SDE columns from our database. Returns null for
 * an unknown id.
 *
 * Cached until the next SDE build is ingested, like the type page's dogma
 * metadata: that is the only time these columns change. A failure throws
 * rather than degrading here, so a database blip is never mistaken for a
 * missing system and written into a cached 404.
 */
async function readSolarSystemPageData(
  systemId: number,
): Promise<SolarSystemPageData | null> {
  "use cache";
  cacheSdeRead();

  if (!Number.isSafeInteger(systemId) || systemId <= 0) return null;

  const system = await prisma.solarSystem.findUnique({
    select: {
      name: true,
      luminosity: true,
      radius: true,
      wormholeClassId: true,
      positionX: true,
      positionY: true,
      positionZ: true,
      securityStatus: true,
      securityClass: true,
      // Its own faction, else its constellation's, else its region's: see
      // `systemFactionId`.
      factionId: true,
      constellation: {
        select: {
          constellationId: true,
          name: true,
          factionId: true,
          region: { select: { regionId: true, name: true, factionId: true } },
        },
      },
      star: {
        select: {
          starId: true,
          typeId: true,
          spectralClass: true,
          temperature: true,
        },
      },
      Planet: {
        select: {
          planetId: true,
          name: true,
          typeId: true,
          _count: {
            select: {
              moons: { where: { isDeleted: false } },
              asteroidBelts: { where: { isDeleted: false } },
            },
          },
        },
        where: { isDeleted: false },
        orderBy: [{ celestialIndex: "asc" }, { planetId: "asc" }],
      },
      stargates: {
        select: {
          stargateId: true,
          typeId: true,
          DestinationStargate: {
            select: {
              solarSystem: {
                select: {
                  solarSystemId: true,
                  name: true,
                  securityStatus: true,
                },
              },
            },
          },
        },
        where: { isDeleted: false },
        orderBy: { stargateId: "asc" },
      },
      stations: {
        select: { stationId: true, name: true, typeId: true },
        where: { isDeleted: false },
        orderBy: { stationId: "asc" },
      },
      isHub: true,
      isBorder: true,
      isFringe: true,
      isCorridor: true,
      isInternational: true,
      isRegional: true,
    },
    where: { solarSystemId: systemId },
  });
  if (!system) return null;

  // Mostly inherited: few systems carry a faction of their own.
  const factionId = systemFactionId(system);
  const faction =
    factionId === null
      ? null
      : await prisma.faction.findUnique({
          select: { name: true },
          where: { factionId },
        });

  const { constellation, star, positionX, positionY, positionZ } = system;
  const { region } = constellation;
  return {
    name: system.name,
    sde: {
      securityStatus: Number(system.securityStatus),
      securityClass: system.securityClass,
      constellation: {
        id: constellation.constellationId,
        name: constellation.name,
      },
      region: region && { id: region.regionId, name: region.name },
      faction:
        factionId === null || !faction
          ? null
          : { id: factionId, name: faction.name },
      star: star && {
        ...star,
        name: starName(system.name),
        temperature: Number(star.temperature),
      },
      planets: system.Planet.map((planet) => ({
        planetId: planet.planetId,
        name: planet.name,
        typeId: planet.typeId,
        moonCount: planet._count.moons,
        beltCount: planet._count.asteroidBelts,
      })),
      stargates: system.stargates.map((stargate) => {
        const destination = stargate.DestinationStargate?.solarSystem;
        return {
          stargateId: stargate.stargateId,
          typeId: stargate.typeId,
          destination: destination
            ? {
                id: destination.solarSystemId,
                name: destination.name,
                securityStatus: Number(destination.securityStatus),
              }
            : null,
        };
      }),
      stations: system.stations,
      luminosity: system.luminosity,
      radius: system.radius,
      wormholeClassId: system.wormholeClassId,
      position:
        positionX != null && positionY != null && positionZ != null
          ? { x: positionX, y: positionY, z: positionZ }
          : null,
      isHub: system.isHub ?? false,
      isBorder: system.isBorder ?? false,
      isFringe: system.isFringe ?? false,
      isCorridor: system.isCorridor ?? false,
      isInternational: system.isInternational ?? false,
      isRegional: system.isRegional ?? false,
    },
  };
}

/**
 * The database read lives here rather than in `Page` so it happens *inside* the
 * Suspense boundary, alongside `params`.
 */
async function PageContent({
  params,
}: Readonly<{ params: Promise<{ systemId: string }> }>) {
  const { systemId } = await params;
  const id = parsePositiveEntityId(systemId);
  if (id === null) notFound();
  const system = await readSolarSystemPageData(id);
  if (!system) notFound();

  return <PageClient systemId={id} systemName={system.name} sde={system.sde} />;
}

export default function Page({
  params,
}: Readonly<{ params: Promise<{ systemId: string }> }>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PageContent params={params} />
    </Suspense>
  );
}
