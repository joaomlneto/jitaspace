import type { Db } from "@jitaspace/db";

import type { AutocompleteChoice, DiscordMessage } from "./types";
import {
  allianceMessage,
  constellationMessage,
  factionMessage,
  regionMessage,
  solarSystemMessage,
  stationMessage,
  typeMessage,
} from "./messages";

export type SearchDb = Pick<
  Db,
  | "type"
  | "solarSystem"
  | "constellation"
  | "region"
  | "alliance"
  | "faction"
  | "station"
>;

/** How a name is matched: from its start, or anywhere in it. */
type NameFilter =
  | { startsWith: string; mode: "insensitive" }
  | { contains: string; mode: "insensitive" };

interface Hit {
  id: number;
  name: string;
}

/**
 * One kind of entity `/search` finds. Each owns its own queries, so adding a
 * category (characters and corporations, once their names are indexed) is one
 * more entry here and a message builder.
 *
 * Every table searched here must either be small or have an index that serves
 * a case-insensitive name match: autocomplete has to answer well inside
 * Discord's 3-second deadline.
 */
interface SearchCategory {
  /** Shown after the name in a suggestion, e.g. "Jita · Solar system". */
  label: string;
  /** Names matching `name`, alphabetically. */
  search: (db: SearchDb, name: NameFilter, take: number) => Promise<Hit[]>;
  /** The reply for one entity, or null when there is no such id. */
  reply: (
    db: SearchDb,
    id: number,
    siteUrl: string,
  ) => Promise<DiscordMessage | null>;
}

const byName = { name: "asc" } as const;

export const SEARCH_CATEGORIES = {
  type: {
    label: "Item",
    search: async (db, name, take) =>
      (
        await db.type.findMany({
          where: { published: true, isDeleted: false, name },
          select: { typeId: true, name: true },
          orderBy: byName,
          take,
        })
      ).map((type) => ({ id: type.typeId, name: type.name })),
    reply: async (db, typeId, siteUrl) => {
      const type = await db.type.findUnique({
        where: { typeId },
        include: { group: { include: { category: true } } },
      });
      return type ? typeMessage({ siteUrl, type }) : null;
    },
  },
  system: {
    label: "Solar system",
    search: async (db, name, take) =>
      (
        await db.solarSystem.findMany({
          where: { isDeleted: false, name },
          select: { solarSystemId: true, name: true },
          orderBy: byName,
          take,
        })
      ).map((system) => ({ id: system.solarSystemId, name: system.name })),
    reply: async (db, solarSystemId, siteUrl) => {
      const system = await db.solarSystem.findUnique({
        where: { solarSystemId },
        select: {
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
        },
      });
      return system
        ? solarSystemMessage({
            siteUrl,
            system: {
              ...system,
              securityStatus: Number(system.securityStatus),
            },
          })
        : null;
    },
  },
  constellation: {
    label: "Constellation",
    search: async (db, name, take) =>
      (
        await db.constellation.findMany({
          where: { isDeleted: false, name },
          select: { constellationId: true, name: true },
          orderBy: byName,
          take,
        })
      ).map((c) => ({ id: c.constellationId, name: c.name })),
    reply: async (db, constellationId, siteUrl) => {
      const constellation = await db.constellation.findUnique({
        where: { constellationId },
        select: {
          constellationId: true,
          name: true,
          region: { select: { regionId: true, name: true } },
          _count: { select: { solarSystems: true } },
        },
      });
      return constellation
        ? constellationMessage({
            siteUrl,
            constellation: {
              ...constellation,
              solarSystemCount: constellation._count.solarSystems,
            },
          })
        : null;
    },
  },
  region: {
    label: "Region",
    search: async (db, name, take) =>
      (
        await db.region.findMany({
          where: { isDeleted: false, name },
          select: { regionId: true, name: true },
          orderBy: byName,
          take,
        })
      ).map((region) => ({ id: region.regionId, name: region.name })),
    reply: async (db, regionId, siteUrl) => {
      const region = await db.region.findUnique({
        where: { regionId },
        select: {
          regionId: true,
          name: true,
          description: true,
          _count: { select: { constellations: true } },
        },
      });
      return region
        ? regionMessage({
            siteUrl,
            region: {
              ...region,
              constellationCount: region._count.constellations,
            },
          })
        : null;
    },
  },
  alliance: {
    label: "Alliance",
    search: async (db, name, take) =>
      (
        await db.alliance.findMany({
          where: { isDeleted: false, name },
          select: { allianceId: true, name: true },
          orderBy: byName,
          take,
        })
      ).map((alliance) => ({ id: alliance.allianceId, name: alliance.name })),
    reply: async (db, allianceId, siteUrl) => {
      const alliance = await db.alliance.findUnique({
        where: { allianceId },
        select: {
          allianceId: true,
          name: true,
          ticker: true,
          dateFounded: true,
          executorCorporation: { select: { corporationId: true, name: true } },
          _count: { select: { memberCorporations: true } },
        },
      });
      return alliance
        ? allianceMessage({
            siteUrl,
            alliance: {
              ...alliance,
              memberCorporationCount: alliance._count.memberCorporations,
            },
          })
        : null;
    },
  },
  faction: {
    label: "Faction",
    search: async (db, name, take) =>
      (
        await db.faction.findMany({
          where: { isDeleted: false, name },
          select: { factionId: true, name: true },
          orderBy: byName,
          take,
        })
      ).map((faction) => ({ id: faction.factionId, name: faction.name })),
    reply: async (db, factionId, siteUrl) => {
      const faction = await db.faction.findUnique({
        where: { factionId },
        select: {
          factionId: true,
          name: true,
          description: true,
          corporationId: true,
          solarSystem: { select: { solarSystemId: true, name: true } },
        },
      });
      return faction ? factionMessage({ siteUrl, faction }) : null;
    },
  },
  station: {
    label: "Station",
    search: async (db, name, take) =>
      (
        await db.station.findMany({
          where: { isDeleted: false, name },
          select: { stationId: true, name: true },
          orderBy: byName,
          take,
        })
      ).map((station) => ({ id: station.stationId, name: station.name })),
    reply: async (db, stationId, siteUrl) => {
      const station = await db.station.findUnique({
        where: { stationId },
        select: {
          stationId: true,
          name: true,
          typeId: true,
          solarSystem: { select: { solarSystemId: true, name: true } },
          owner: { select: { corporationId: true, name: true } },
        },
      });
      return station ? stationMessage({ siteUrl, station }) : null;
    },
  },
} satisfies Record<string, SearchCategory>;

export type SearchCategoryKey = keyof typeof SEARCH_CATEGORIES;

const isCategory = (key: string): key is SearchCategoryKey =>
  Object.hasOwn(SEARCH_CATEGORIES, key);

export interface SearchResult {
  category: SearchCategoryKey;
  id: number;
  name: string;
}

export const AUTOCOMPLETE_LIMIT = 25;

/** Queries shorter than this match too much to be worth suggesting. */
const MIN_QUERY_LENGTH = 2;

const CATEGORY_KEYS = Object.keys(SEARCH_CATEGORIES) as SearchCategoryKey[];

/**
 * Each category's matches for `name`, merged and ranked: exact names first,
 * then shorter names (a prefix that is most of the name), then alphabetically.
 */
async function searchAll(
  db: SearchDb,
  name: NameFilter,
  query: string,
  take: number,
  exclude: ReadonlySet<string>,
): Promise<SearchResult[]> {
  const perCategory = await Promise.all(
    CATEGORY_KEYS.map(async (category) =>
      (
        await SEARCH_CATEGORIES[category].search(db, name, take + exclude.size)
      ).map((hit) => ({ category, ...hit })),
    ),
  );
  const q = query.toLowerCase();
  return perCategory
    .flat()
    .filter((result) => !exclude.has(choiceValue(result)))
    .sort(
      (a, b) =>
        Number(b.name.toLowerCase() === q) -
          Number(a.name.toLowerCase() === q) ||
        a.name.length - b.name.length ||
        a.name.localeCompare(b.name),
    )
    .slice(0, take);
}

/**
 * Entities whose name starts with, then contains, the query: every category
 * is asked in parallel, so one round of queries (two when few names start
 * with it) answers.
 */
export async function search(
  db: SearchDb,
  query: string,
  limit = AUTOCOMPLETE_LIMIT,
): Promise<SearchResult[]> {
  const q = query.trim();
  if (q.length < MIN_QUERY_LENGTH) return [];
  const found = await searchAll(
    db,
    { startsWith: q, mode: "insensitive" },
    q,
    limit,
    new Set(),
  );
  if (found.length < limit) {
    found.push(
      ...(await searchAll(
        db,
        { contains: q, mode: "insensitive" },
        q,
        limit - found.length,
        new Set(found.map(choiceValue)),
      )),
    );
  }
  return found;
}

/** What an autocomplete choice carries back: `<category>:<id>`. */
export const choiceValue = ({ category, id }: Omit<SearchResult, "name">) =>
  `${category}:${id}`;

/** The category and id in a choice's value, or null for free-typed text. */
export function parseChoiceValue(
  value: string,
): { category: SearchCategoryKey; id: number } | null {
  const match = /^([a-z]+):(\d{1,12})$/.exec(value);
  if (!match?.[1] || !match[2] || !isCategory(match[1])) return null;
  return { category: match[1], id: Number(match[2]) };
}

export const searchChoices = (results: SearchResult[]): AutocompleteChoice[] =>
  results.map((result) => {
    const suffix = ` · ${SEARCH_CATEGORIES[result.category].label}`;
    const name =
      result.name.length + suffix.length <= 100
        ? result.name
        : `${result.name.slice(0, 100 - suffix.length - 1).trimEnd()}…`;
    return { name: `${name}${suffix}`, value: choiceValue(result) };
  });

/**
 * The reply for a `/search` value: the entity a picked suggestion names, else
 * the best match for the typed text. Null when nothing matches.
 */
export async function searchReply(
  db: SearchDb,
  value: string,
  siteUrl: string,
): Promise<DiscordMessage | null> {
  const picked = parseChoiceValue(value);
  if (picked) {
    const message = await SEARCH_CATEGORIES[picked.category].reply(
      db,
      picked.id,
      siteUrl,
    );
    if (message) return message;
  }
  const [best] = await search(db, value, 1);
  if (!best) return null;
  return SEARCH_CATEGORIES[best.category].reply(db, best.id, siteUrl);
}
