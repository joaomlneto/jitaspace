interface NamedRef {
  id: number;
  name: string;
}

export interface SystemStar {
  starId: number;
  name: string;
  typeId: number;
  spectralClass: string;
  temperature: number;
}

export interface SystemPlanet {
  planetId: number;
  name: string;
  typeId: number;
  moonCount: number;
  beltCount: number;
}

export interface SystemStargate {
  stargateId: number;
  typeId: number;
  /** The system on the other side; null when the SDE does not link the gate. */
  destination: (NamedRef & { securityStatus: number }) | null;
}

export interface SystemStation {
  stationId: number;
  name: string;
  typeId: number;
}

/**
 * Everything static about a solar system, read on the server from our own
 * database and handed to the client page as a plain, serializable prop.
 *
 * It must come from the server: ESI's robots.txt disallows everything, so what
 * the browser fetches from there never reaches a search engine, which then sees
 * every system as the same empty page. ESI supplies only the live side
 * (jumps, kills, sovereignty, incursions, faction warfare, cost indices).
 */
export interface SolarSystemSdeInfo {
  securityStatus: number;
  securityClass: string | null;
  constellation: NamedRef;
  region: NamedRef | null;
  faction: NamedRef | null;
  star: SystemStar | null;
  planets: SystemPlanet[];
  stargates: SystemStargate[];
  stations: SystemStation[];
  luminosity: number | null;
  radius: number | null;
  wormholeClassId: number | null;
  position: { x: number; y: number; z: number } | null;
  isHub: boolean;
  isBorder: boolean;
  isFringe: boolean;
  isCorridor: boolean;
  isInternational: boolean;
  isRegional: boolean;
}
