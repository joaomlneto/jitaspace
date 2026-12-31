import { describe, expect, it } from "@jest/globals";

import type {
  TypeListCatalogue,
  TypeListRow,
  TypeListTypeRow,
} from "../utils/typeListDescriptions";
import {
  buildTypeListInput,
  checkTypeListDescription,
  dungeonIdsInName,
  typeListLinkableIds,
} from "../utils/typeListDescriptions";

const type = (
  typeId: number,
  name: string,
  groupId: number,
  extra: Partial<TypeListTypeRow> = {},
): TypeListTypeRow => ({
  typeId,
  name,
  groupId,
  published: true,
  metaGroup: null,
  faction: null,
  ...extra,
});

const catalogue: TypeListCatalogue = {
  types: [
    type(9, "Test Frigate", 25, { published: false }),
    type(587, "Rifter", 25, { faction: "Minmatar Republic" }),
    type(17930, "Worm", 25, { metaGroup: "Faction" }),
    type(670, "Capsule", 29),
    type(638, "Raven", 27, { faction: "Caldari State" }),
    type(34, "Tritanium", 18),
  ],
  groups: new Map([
    [25, { name: "Frigate", categoryId: 6 }],
    [27, { name: "Battleship", categoryId: 6 }],
    [29, { name: "Capsule", categoryId: 6 }],
    [18, { name: "Mineral", categoryId: 4 }],
  ]),
  categories: new Map([
    [6, "Ship"],
    [4, "Material"],
  ]),
  typeDescriptions: new Map([[34, "The <b>main</b>  building block."]]),
  listNames: [
    { typeListId: 1, name: "FleetEvaluationIsFleetShip" },
    { typeListId: 2, name: "FleetEvaluationIsCapital" },
    { typeListId: 3, name: "NonTradableItems" },
  ],
};

const list = (extra: Partial<TypeListRow> = {}): TypeListRow => ({
  typeListId: 1,
  name: "FleetEvaluationIsFleetShip",
  displayName: null,
  displayDescription: null,
  rules: [],
  ...extra,
});

/** Every ship but the capsule group and the Worm. */
const ships = list({
  rules: [
    { included: true, refType: "category", refId: 6 },
    { included: false, refType: "group", refId: 29 },
    { included: false, refType: "type", refId: 17930 },
  ],
});

describe("dungeonIdsInName", () => {
  it("reads the dungeons a restriction list is named after", () => {
    expect(dungeonIdsInName("Dungeon Ship Restrictions [6440, 8603]")).toEqual([
      6440, 8603,
    ]);
  });

  it("ignores numbers in any other name", () => {
    expect(dungeonIdsInName("OreUIGroup11")).toEqual([]);
  });
});

describe("buildTypeListInput", () => {
  it("resolves members with exclusions winning, and says what is missing", () => {
    const { members, includes, excludes } = buildTypeListInput(
      ships,
      {},
      catalogue,
    );
    expect(members.total).toBe(3);
    expect(members.published).toBe(2);
    expect(members.byGroup.shown).toEqual([
      {
        group: { id: 25, name: "Frigate", category: "Ship" },
        members: 2,
        published: 1,
        techLevels: { "Tech I": 1 },
        factions: { "Minmatar Republic": 1 },
        notInList: { total: 1, shown: ["Worm"] },
        // The published type comes before the unpublished one.
        examples: [
          { id: 587, name: "Rifter" },
          { id: 9, name: "Test Frigate" },
        ],
      },
      expect.objectContaining({ members: 1, published: 1 }),
    ]);
    expect(members.shipGroupsLeftOut).toEqual([{ id: 29, name: "Capsule" }]);
    expect(includes.categories).toEqual([{ id: 6, name: "Ship" }]);
    expect(excludes.groups.shown).toEqual([{ id: 29, name: "Capsule" }]);
    expect(excludes.types.shown).toEqual([{ id: 17930, name: "Worm" }]);
  });

  it("leaves ship groups out of a list that is not only ships", () => {
    const input = buildTypeListInput(
      list({
        rules: [
          { included: true, refType: "type", refId: 587 },
          { included: true, refType: "type", refId: 34 },
        ],
      }),
      {},
      catalogue,
    );
    expect(input.members.shipGroupsLeftOut).toBeUndefined();
    expect(input.itemDescriptions).toEqual([
      { name: "Tritanium", text: "The main building block." },
    ]);
  });

  it("handles an empty list and ids that no longer exist", () => {
    const empty = buildTypeListInput(list(), {}, catalogue);
    expect(empty.members).toEqual({
      total: 0,
      published: 0,
      byGroup: { total: 0, shown: [] },
    });
    const dangling = buildTypeListInput(
      list({ rules: [{ included: true, refType: "group", refId: 999 }] }),
      {},
      catalogue,
    );
    expect(dangling.includes.groups.shown).toEqual([{ id: 999, name: "#999" }]);
  });

  it("names similar lists, but not for dungeon lists", () => {
    expect(
      buildTypeListInput(list(), {}, catalogue).listsWithSimilarNames,
    ).toEqual(["FleetEvaluationIsCapital"]);
    expect(
      buildTypeListInput(
        list({ name: "Dungeon Ship Restrictions [3048]" }),
        {},
        catalogue,
      ).listsWithSimilarNames,
    ).toEqual([]);
  });

  it("strips CCP's markup, and drops uses with no rows", () => {
    const input = buildTypeListInput(
      list({ displayDescription: "<b>Tech 1</b> ships" }),
      {
        trapsTriggeredByTheseTypes: [],
        itemsThatLinkOnlyWithTheseShips: [{ id: 60244, name: "Beacon" }],
      },
      catalogue,
    );
    expect(input.ccpDescription).toBe("Tech 1 ships");
    expect(input.usedBy).toEqual({
      itemsThatLinkOnlyWithTheseShips: {
        total: 1,
        shown: [{ id: 60244, name: "Beacon" }],
      },
    });
  });
});

describe("checkTypeListDescription", () => {
  const input = buildTypeListInput(
    ships,
    {
      allowedShipsInDungeons: [
        { id: 9605, name: "Small Site", archetype: null, faction: null },
      ],
      allowedShipsInMissions: [{ id: 13745, name: "Smash the Supplier" }],
      itemsThatLinkOnlyWithTheseShips: [{ id: 60244, name: "Beacon" }],
      trapsTriggeredByTheseTypes: [{ id: 57556, name: "Trap" }],
      systemEffectsWithAnExtraBuff: [{ id: 30844, name: "Pulsar" }],
      assemblyLinesWithSpecialRates: [{ id: 186, name: "Line" }],
    },
    catalogue,
  );

  it("lets a description link rules, members, left-out groups and uses", () => {
    expect([...typeListLinkableIds(input)].sort()).toEqual(
      [
        "/category/6",
        "/dungeon/9605",
        "/group/25",
        "/group/27",
        "/group/29",
        "/mission/13745",
        "showinfo:17930",
        "showinfo:30844",
        "showinfo:57556",
        "showinfo:587",
        "showinfo:60244",
        "showinfo:638",
        "showinfo:9",
      ].sort(),
    );
  });

  it("accepts linked text and rejects unknown links and numbers", () => {
    expect(
      checkTypeListDescription(
        'Ships allowed into <a href="/mission/13745">Smash the Supplier</a>.',
        input,
      ),
    ).toBeNull();
    // An assembly line has no page to link.
    expect(
      checkTypeListDescription('Items for <a href="/line/186">it</a>.', input),
    ).toBe("link to /line/186");
    expect(checkTypeListDescription("Tech 1 ships.", input)).toBe("a number");
  });
});
