/**
 * The rules behind TypeList.customDescription, shared by
 * scripts/describe-type-lists.ts and its tests: the prompt Claude writes from,
 * how its input is put together, and what a finished description may link.
 */
import type { Ref } from "./dogmaEffectDescriptions";
import { checkLinkedDescription } from "./linkedDescriptions";

export const TYPE_LIST_SYSTEM_PROMPT = `You write short descriptions of EVE Online type lists for JitaSpace, a reference website. A type list is a named set of item types that the game's data uses wherever it needs one: which ships may enter a site, what a trap reacts to, what can be compressed. It is defined by rules that include or exclude types, groups and categories. Most lists have only an internal developer name. Players read your text at the top of the list's page, which also shows its rules and every member.

Write one or two sentences, about 150 and never more than 240 visible characters. Lead with what the list is: the role it plays in the game ("Ships allowed into…", "Items that cannot be…", "What a trap reacts to"). Then say, briefly, what is in it. A reader who stops after the first few words should already know what the list is for. Never open with an inventory of members when a role is known or can be inferred.

Format: plain text with links, and no other markup. Link the first mention of each item type, group, category, dungeon and mission you name, using its id from the input and exactly one of these forms:
- an item type: <a href="showinfo:TYPEID">Name</a>
- a group: <a href="/group/GROUPID">Name</a>
- a category: <a href="/category/CATEGORYID">Name</a>
- a dungeon: <a href="/dungeon/DUNGEONID">Name</a>
- a mission: <a href="/mission/MISSIONID">Name</a>
Only link ids that appear in the input. Never write other tags, entities or markdown.

Rules:
- Use only the data provided. Do not add game mechanics, history or lore that is not in it.
- Work out the role from usedBy first, then ccpDisplayName and ccpDescription, then the internal name read together with listsWithSimilarNames. usedBy and CCP's text are facts: state them plainly. A role that comes only from the internal name is an inference: mark it with one light word such as "likely" or "apparently", never with "its name suggests". Do not infer more than the name says.
- When the internal name does not say clearly what the list does, do not repeat it as if it were a role: define the list by what its members have in common, and stop.
- Never state or hint that a use is unknown, missing or undocumented.
- Summarise: name the common trait ("Tech I frigates and destroyers of the four empires") rather than listing members. Name individual members only when there are three or fewer. The summary must be true of every member, so mention exclusions that a player would not expect.
- Check the summary against techLevels, factions, notInList and shipGroupsLeftOut before you write it. If a few members do not fit the trait, say "mostly" or name them; never say something is left out unless the input shows it is. CCP's own description may be slightly wrong about members: trust the members.
- Describe exclusions by their common trait as well ("Tech I logistics ships"), not by one example.
- Name at most five groups. When there are more, use a broader word for them. Freighters, jump freighters, dreadnoughts, carriers, supercarriers, titans, force auxiliaries and capital industrial ships are capital ships; every other ship is subcapital. Write "or other capital ships" only after a capital ship: Black Ops and Flag Cruisers are not.
- In systemEffectsWithAnExtraBuff, each effect also affects other ships in the usual way; only one extra buff is reserved for the list's types. Say "gives them an extra modifier", never that the effect applies only to them.
- Do not copy CCP's own display name or description.
- No numbers or counts. Write "Tech I" and "Tech II", not "Tech 1" or "Tech 2".
- Do not begin with "This list" or "A list of", and do not repeat the internal name.
- When the list has no members, say that it is empty.

How to read the input: a type is a member when an include rule matches it (by itself, its group or its category) and no exclude rule does. members.byGroup counts the members of each group, with a few examples, the tech levels and factions of its published members, and notInList: published types of that group that are not members. When a group has a notInList, do not say the list has the whole group. Unpublished types are not available to players.

Reply with the description only.`;

/** How many rules, groups and uses of each kind the model sees. */
const MAX_LISTED = 40;
const MAX_USES = 15;
const MAX_EXAMPLES = 5;
const MAX_MISSING = 12;
/** Lists this small also show CCP's description of a few members. */
const SMALL_LIST = 12;
const SHIP_CATEGORY_ID = 6;

export interface TypeListTypeRow {
  typeId: number;
  name: string;
  groupId: number;
  published: boolean;
  /** "Tech I", "Tech II", "Faction"…; null counts as Tech I. */
  metaGroup: string | null;
  faction: string | null;
}

export interface TypeListRuleRow {
  included: boolean;
  refType: "type" | "group" | "category";
  refId: number;
}

export interface TypeListRow {
  typeListId: number;
  name: string;
  displayName: string | null;
  displayDescription: string | null;
  rules: TypeListRuleRow[];
}

/** What the game's data uses a list for; absent when nothing does. */
export interface TypeListUses {
  allowedShipsInDungeons?: (Ref & {
    archetype: string | null;
    faction: string | null;
  })[];
  allowedShipsInMissions?: Ref[];
  itemsThatLinkOnlyWithTheseShips?: Ref[];
  trapsTriggeredByTheseTypes?: Ref[];
  systemEffectsWithAnExtraBuff?: Ref[];
  assemblyLinesWithSpecialRates?: Ref[];
}

/** The static data every list is read against. */
export interface TypeListCatalogue {
  types: TypeListTypeRow[];
  groups: Map<number, { name: string; categoryId: number }>;
  categories: Map<number, string>;
  /** CCP's description of the types that a rule names. */
  typeDescriptions: Map<number, string>;
  listNames: { typeListId: number; name: string }[];
}

interface Capped<T> {
  total: number;
  shown: T[];
}

type Tally = Record<string, number>;

interface RuleSummary {
  categories: Ref[];
  groups: Capped<Ref>;
  types: Capped<Ref>;
}

export interface TypeListInput {
  typeListId: number;
  internalName: string;
  ccpDisplayName: string | null;
  ccpDescription: string | null;
  listsWithSimilarNames: string[];
  itemDescriptions?: { name: string; text: string }[];
  includes: RuleSummary;
  excludes: RuleSummary;
  members: {
    total: number;
    published: number;
    byGroup: Capped<{
      group: Ref & { category: string | null };
      members: number;
      published: number;
      techLevels: Tally;
      factions: Tally;
      notInList?: Capped<string>;
      examples: Ref[];
    }>;
    /** For a list of ships only: ship groups with no member in it. */
    shipGroupsLeftOut?: Ref[];
  };
  usedBy: {
    [K in keyof TypeListUses]: Capped<NonNullable<TypeListUses[K]>[0]>;
  };
}

const cap = <T>(rows: T[], max = MAX_LISTED): Capped<T> => ({
  total: rows.length,
  shown: rows.slice(0, max),
});

const plainText = (html: string | null | undefined) =>
  html
    ?.split(/<[^<>]*>/)
    .join("")
    .replace(/\s+/g, " ")
    .trim() ?? "";

const tally = (values: (string | null)[]): Tally => {
  const counts: Tally = {};
  for (const value of values) {
    if (value !== null) counts[value] = (counts[value] ?? 0) + 1;
  }
  return counts;
};

/** The first word of an internal name: `FleetEvaluationIsCapital` → `Fleet`. */
const firstWord = (name: string) =>
  name
    .split(/[^A-Za-z0-9]+|(?<=[a-z])(?=[A-Z])/)
    .find((word) => word.length > 2);

/**
 * The dungeons a "Dungeon Ship Restrictions [3048]" list is named after. Most
 * are not in dungeons.yaml, but a mission may name the same dungeon.
 */
export function dungeonIdsInName(name: string): number[] {
  if (!name.startsWith("Dungeon Ship Restrictions")) return [];
  return (name.match(/\d+/g) ?? []).map(Number);
}

/** Puts together everything the model reads about one list. */
export function buildTypeListInput(
  list: TypeListRow,
  uses: TypeListUses,
  catalogue: TypeListCatalogue,
): TypeListInput {
  const { types, groups, categories } = catalogue;
  const ids = (included: boolean, refType: TypeListRuleRow["refType"]) =>
    list.rules
      .filter((r) => r.included === included && r.refType === refType)
      .map((r) => r.refId);
  const typeNames = new Map(types.map((t) => [t.typeId, t.name]));
  const groupRef = (id: number): Ref => ({
    id,
    name: groups.get(id)?.name ?? `#${id}`,
  });
  const summary = (included: boolean): RuleSummary => ({
    categories: ids(included, "category").map((id) => ({
      id,
      name: categories.get(id) ?? `#${id}`,
    })),
    groups: cap(ids(included, "group").map(groupRef)),
    types: cap(
      ids(included, "type").map((id) => ({
        id,
        name: typeNames.get(id) ?? `#${id}`,
      })),
    ),
  });
  const matcher = (included: boolean) => {
    const typeIds = new Set(ids(included, "type"));
    const groupIds = new Set(ids(included, "group"));
    const categoryIds = new Set(ids(included, "category"));
    return (t: TypeListTypeRow) =>
      typeIds.has(t.typeId) ||
      groupIds.has(t.groupId) ||
      categoryIds.has(groups.get(t.groupId)?.categoryId ?? -1);
  };
  const isIncluded = matcher(true);
  const isExcluded = matcher(false);

  const members: TypeListTypeRow[] = [];
  const membersOf = new Map<number, TypeListTypeRow[]>();
  /** Published types that are not members, by group. */
  const othersOf = new Map<number, string[]>();
  const publishedShipGroups = new Set<number>();
  for (const t of types) {
    if (t.published && groups.get(t.groupId)?.categoryId === SHIP_CATEGORY_ID) {
      publishedShipGroups.add(t.groupId);
    }
    if (isIncluded(t) && !isExcluded(t)) {
      members.push(t);
      membersOf.set(t.groupId, [...(membersOf.get(t.groupId) ?? []), t]);
    } else if (t.published) {
      othersOf.set(t.groupId, [...(othersOf.get(t.groupId) ?? []), t.name]);
    }
  }

  const byGroup = [...membersOf]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([groupId, rows]) => {
      const published = rows.filter((t) => t.published);
      const others = othersOf.get(groupId);
      const categoryId = groups.get(groupId)?.categoryId;
      return {
        group: {
          ...groupRef(groupId),
          category:
            categoryId === undefined
              ? null
              : (categories.get(categoryId) ?? null),
        },
        members: rows.length,
        published: published.length,
        techLevels: tally(published.map((t) => t.metaGroup ?? "Tech I")),
        factions: tally(published.map((t) => t.faction)),
        ...(others ? { notInList: cap(others, MAX_MISSING) } : {}),
        // Published types first: they are the ones players know.
        examples: [...published, ...rows.filter((t) => !t.published)]
          .slice(0, MAX_EXAMPLES)
          .map((t) => ({ id: t.typeId, name: t.name })),
      };
    });

  const onlyShips =
    members.length > 0 &&
    [...membersOf.keys()].every(
      (id) => groups.get(id)?.categoryId === SHIP_CATEGORY_ID,
    );
  const itemDescriptions =
    members.length > SMALL_LIST
      ? []
      : members
          .map((t) => ({
            name: t.name,
            text: plainText(catalogue.typeDescriptions.get(t.typeId)).slice(
              0,
              220,
            ),
          }))
          .filter((t) => t.text !== "")
          .slice(0, 3);
  const word = firstWord(list.name);
  const dungeonList = dungeonIdsInName(list.name).length > 0;

  return {
    typeListId: list.typeListId,
    internalName: list.name,
    ccpDisplayName: plainText(list.displayName) || null,
    ccpDescription: plainText(list.displayDescription) || null,
    // Every dungeon list starts with the same words, which says nothing.
    listsWithSimilarNames:
      word === undefined || dungeonList
        ? []
        : catalogue.listNames
            .filter(
              (other) =>
                other.typeListId !== list.typeListId &&
                firstWord(other.name) === word,
            )
            .map((other) => other.name)
            .slice(0, 10),
    ...(itemDescriptions.length > 0 ? { itemDescriptions } : {}),
    includes: summary(true),
    excludes: summary(false),
    members: {
      total: members.length,
      published: members.filter((t) => t.published).length,
      byGroup: cap(byGroup),
      ...(onlyShips
        ? {
            shipGroupsLeftOut: [...publishedShipGroups]
              .filter((id) => !membersOf.has(id))
              .map(groupRef),
          }
        : {}),
    },
    usedBy: Object.fromEntries(
      (Object.entries(uses) as [string, Ref[]][])
        .filter(([, rows]) => rows.length > 0)
        .map(([use, rows]) => [use, cap(rows, MAX_USES)]),
    ),
  };
}

/** Every href the input lets a description link. */
export function typeListLinkableIds(input: TypeListInput): Set<string> {
  const hrefs = new Set<string>();
  const add = (prefix: string, refs: Ref[] | undefined) => {
    for (const ref of refs ?? []) hrefs.add(`${prefix}${ref.id}`);
  };
  for (const rules of [input.includes, input.excludes]) {
    add("/category/", rules.categories);
    add("/group/", rules.groups.shown);
    add("showinfo:", rules.types.shown);
  }
  for (const { group, examples } of input.members.byGroup.shown) {
    add("/group/", [group]);
    add("showinfo:", examples);
  }
  add("/group/", input.members.shipGroupsLeftOut);
  const { usedBy } = input;
  add("/dungeon/", usedBy.allowedShipsInDungeons?.shown);
  add("/mission/", usedBy.allowedShipsInMissions?.shown);
  add("showinfo:", usedBy.itemsThatLinkOnlyWithTheseShips?.shown);
  add("showinfo:", usedBy.trapsTriggeredByTheseTypes?.shown);
  add("showinfo:", usedBy.systemEffectsWithAnExtraBuff?.shown);
  return hrefs;
}

/** Why a description must be redone, or null when it is fine. */
export function checkTypeListDescription(
  text: string,
  input: TypeListInput,
): string | null {
  return checkLinkedDescription(text, typeListLinkableIds(input));
}
