import type { Prisma } from "@jitaspace/db";

/** Where a celestial is: its solar system, and what that system is part of. */
export interface SystemLocation {
  id: number;
  name: string;
  securityStatus: number;
  constellation: { id: number; name: string };
  region: { id: number; name: string } | null;
}

/** The columns `toSystemLocation` needs, for a `solarSystem` relation. */
export const systemLocationSelect = {
  solarSystemId: true,
  name: true,
  securityStatus: true,
  constellation: {
    select: {
      constellationId: true,
      name: true,
      region: { select: { regionId: true, name: true } },
    },
  },
} satisfies Prisma.SolarSystemSelect;

type SystemRow = Prisma.SolarSystemGetPayload<{
  select: typeof systemLocationSelect;
}>;

/** The row as a plain object a client component can take as a prop. */
export function toSystemLocation(system: SystemRow): SystemLocation {
  const { constellation } = system;
  const { region } = constellation;
  return {
    id: system.solarSystemId,
    name: system.name,
    securityStatus: Number(system.securityStatus),
    constellation: {
      id: constellation.constellationId,
      name: constellation.name,
    },
    region: region && { id: region.regionId, name: region.name },
  };
}

/**
 * A star's name, as ESI gives it. The SDE does not name stars, so our table
 * only has the system's name, which would title both pages the same.
 */
export const starName = (systemName: string) => `${systemName} - Star`;
