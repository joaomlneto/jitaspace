/**
 * How an SDE record becomes a row, for the tables whose rows can also be created
 * one at a time (`ensureStaticRows`, `createCorpAndItsRefRecords`). The ingests
 * build theirs with the same functions.
 */
import Decimal from "decimal.js";

import type { Prisma } from "@jitaspace/db";

import {
  enString,
  optionalBoolean,
  optionalNumber,
  plainString,
  requiredBoolean,
  requiredNumber,
  subRecord,
} from "./sdeFields";

type SdeRow = Record<string, unknown>;

export const toTypeRow = (
  record: SdeRow,
  id: number,
): Prisma.TypeCreateManyInput => ({
  typeId: id,
  name: enString(record.name) ?? "",
  description: enString(record.description) ?? "",
  groupId: requiredNumber(record.groupID),
  published: requiredBoolean(record.published),
  capacity: optionalNumber(record.capacity),
  mass: optionalNumber(record.mass),
  volume: optionalNumber(record.volume),
  radius: optionalNumber(record.radius),
  portionSize: optionalNumber(record.portionSize),
  // On 47,698 of 53,941 types (build 3739102); absent on the rest.
  packagedVolume: optionalNumber(record.packagedVolume),
  graphicId: optionalNumber(record.graphicID),
  iconId: optionalNumber(record.iconID),
  marketGroupId: optionalNumber(record.marketGroupID),
  // SDE-only columns.
  basePrice: optionalNumber(record.basePrice),
  metaLevel: optionalNumber(record.metaLevel),
  techLevel: optionalNumber(record.techLevel),
  soundId: optionalNumber(record.soundID),
  variationParentTypeId: optionalNumber(record.variationParentTypeID),
  shipTreeGroupId: optionalNumber(record.shipTreeGroupID),
  raceId: optionalNumber(record.raceID),
  metaGroupId: optionalNumber(record.metaGroupID),
  isRepackable: optionalBoolean(record.isRepackable),
  isDynamicType: optionalBoolean(record.isDynamicType),
  factionId: optionalNumber(record.factionID),
  isDeleted: false,
});

export const toGroupRow = (
  record: SdeRow,
  id: number,
): Prisma.GroupCreateManyInput => ({
  groupId: id,
  categoryId: requiredNumber(record.categoryID),
  name: enString(record.name) ?? "",
  published: requiredBoolean(record.published),
  anchorable: optionalBoolean(record.anchorable),
  anchored: optionalBoolean(record.anchored),
  fittableNonSingleton: optionalBoolean(record.fittableNonSingleton),
  useBasePrice: optionalBoolean(record.useBasePrice),
  iconId: optionalNumber(record.iconID),
  isDeleted: false,
});

export const toCategoryRow = (
  record: SdeRow,
  id: number,
): Prisma.CategoryCreateManyInput => ({
  categoryId: id,
  name: enString(record.name) ?? "",
  published: requiredBoolean(record.published),
  iconId: optionalNumber(record.iconID),
  isDeleted: false,
});

export const toSolarSystemRow = (
  record: SdeRow,
  id: number,
): Prisma.SolarSystemCreateManyInput => {
  // The SDE nests the system's galactic coordinates under `position`;
  // they are flattened into three columns, as KillmailVictim does.
  const position = subRecord(record.position);
  const position2d = subRecord(record.position2D);
  return {
    solarSystemId: id,
    name: enString(record.name) ?? "",
    constellationId: requiredNumber(record.constellationID),
    securityClass: plainString(record.securityClass),
    securityStatus: new Decimal(optionalNumber(record.securityStatus) ?? 0),
    starId: optionalNumber(record.starID),
    wormholeClassId: optionalNumber(record.wormholeClassID),
    visualEffect: plainString(record.visualEffect),
    isRegional: optionalBoolean(record.regional),
    isInternational: optionalBoolean(record.international),
    isHub: optionalBoolean(record.hub),
    isBorder: optionalBoolean(record.border),
    isFringe: optionalBoolean(record.fringe),
    isCorridor: optionalBoolean(record.corridor),
    luminosity: optionalNumber(record.luminosity),
    radius: optionalNumber(record.radius),
    positionX: optionalNumber(position.x),
    positionY: optionalNumber(position.y),
    positionZ: optionalNumber(position.z),
    position2dX: optionalNumber(position2d.x),
    position2dY: optionalNumber(position2d.y),
    factionId: optionalNumber(record.factionID),
    isDeleted: false,
  };
};

export const toConstellationRow = (
  record: SdeRow,
  id: number,
): Prisma.ConstellationCreateManyInput => {
  // Galactic coordinates of the constellation centre, flattened into
  // three columns, like a solar system's.
  const position = subRecord(record.position);
  return {
    constellationId: id,
    name: enString(record.name) ?? "",
    regionId: requiredNumber(record.regionID),
    wormholeClassId: optionalNumber(record.wormholeClassID),
    positionX: optionalNumber(position.x),
    positionY: optionalNumber(position.y),
    positionZ: optionalNumber(position.z),
    factionId: optionalNumber(record.factionID),
    isDeleted: false,
  };
};

export const toRegionRow = (
  record: SdeRow,
  id: number,
): Prisma.RegionCreateManyInput => {
  const nebulaGraphicId = optionalNumber(record.nebulaID);
  // Galactic coordinates of the region centre, flattened into three
  // columns, like a solar system's.
  const position = subRecord(record.position);
  return {
    regionId: id,
    name: enString(record.name) ?? "",
    description: enString(record.description),
    nebulaGraphicId,
    wormholeClassId: optionalNumber(record.wormholeClassID),
    positionX: optionalNumber(position.x),
    positionY: optionalNumber(position.y),
    positionZ: optionalNumber(position.z),
    factionId: optionalNumber(record.factionID),
    isDeleted: false,
  };
};

/** Without the station counts, which only the full ingest can work out. */
export const toFactionRow = (record: SdeRow, id: number) =>
  ({
    factionId: id,
    name: enString(record.name) ?? "",
    description: enString(record.description) ?? "",
    isUnique: requiredBoolean(record.uniqueName),
    corporationId: optionalNumber(record.corporationID),
    militiaCorporationId: optionalNumber(record.militiaCorporationID),
    solarSystemId: optionalNumber(record.solarSystemID),
    sizeFactor: requiredNumber(record.sizeFactor),
    flatLogo: plainString(record.flatLogo),
    flatLogoWithName: plainString(record.flatLogoWithName),
    iconId: optionalNumber(record.iconID),
    // Only the four empire factions carry a tagline.
    shortDescription: enString(record.shortDescription),
    isDeleted: false,
  }) satisfies Partial<Prisma.FactionCreateManyInput>;

/**
 * Without `factionId`: races.yaml has no faction, and ESI's `alliance_id`, its
 * only source, went with /universe/races at compatibility date 2026-11-19. The
 * six races ESI named a faction for keep it; a new race has none. Faction
 * `memberRaces` cannot stand in: several factions list each race.
 */
export const toRaceRow = (record: SdeRow, id: number) =>
  ({
    raceId: id,
    name: enString(record.name) ?? "",
    description: enString(record.description),
    shipTypeId: optionalNumber(record.shipTypeID),
    iconId: optionalNumber(record.iconID),
    isDeleted: false,
  }) satisfies Prisma.RaceCreateManyInput;

/**
 * `races` are the records of races.yaml. A bloodline's starting ship is its
 * race's: bloodlines.yaml has no ship of its own, and ESI's `ship_type_id`
 * equalled the race's `shipTypeID` on all 18 bloodlines (checked 2026-11-24,
 * null for the non-playable races).
 */
export const toBloodlineRow = (
  record: SdeRow,
  id: number,
  races: ReadonlyMap<number, SdeRow>,
) => {
  const raceId = requiredNumber(record.raceID);
  return {
    bloodlineId: id,
    corporationId: requiredNumber(record.corporationID),
    raceId,
    shipTypeId: optionalNumber(races.get(raceId)?.shipTypeID),
    name: enString(record.name) ?? "",
    description: enString(record.description) ?? "",
    charisma: requiredNumber(record.charisma),
    intelligence: requiredNumber(record.intelligence),
    memory: requiredNumber(record.memory),
    perception: requiredNumber(record.perception),
    willpower: requiredNumber(record.willpower),
    iconId: optionalNumber(record.iconID),
    isDeleted: false,
  } satisfies Prisma.BloodlineCreateManyInput;
};

/**
 * Without the name, which npcStations.yaml does not have. `typeRaces` holds the
 * race of each station type: a station's race is its type's, which is what ESI
 * reported (all 61 stations sampled on 2026-11-24).
 */
export const toStationRow = (
  record: SdeRow,
  id: number,
  typeRaces: ReadonlyMap<number, number | null>,
) => {
  const typeId = requiredNumber(record.typeID);
  // In-system coordinates, flattened into three columns like a solar system's
  // galactic ones.
  const position = subRecord(record.position);
  return {
    stationId: id,
    solarSystemId: requiredNumber(record.solarSystemID),
    typeId,
    ownerId: requiredNumber(record.ownerID),
    raceId: typeRaces.get(typeId) ?? null,
    reprocessingEfficiency: requiredNumber(record.reprocessingEfficiency),
    reprocessingStationsTake: requiredNumber(record.reprocessingStationsTake),
    reprocessingHangarFlag: optionalNumber(record.reprocessingHangarFlag),
    operationId: requiredNumber(record.operationID),
    // Not a foreign key: it is a moon (3,986), a planet (1,223) or, for Zarzakh
    // alone, a star.
    orbitId: requiredNumber(record.orbitID),
    positionX: optionalNumber(position.x),
    positionY: optionalNumber(position.y),
    positionZ: optionalNumber(position.z),
    isDeleted: false,
  } satisfies Partial<Prisma.StationCreateManyInput>;
};
