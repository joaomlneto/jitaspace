import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";

// The type and system routes resolve their SDE half on the server and
// hand it to the client page as props. Each resolver is module-private, so these
// tests drive it the way Next does: call the route's default export, then resolve
// the async `PageContent` child inside its Suspense boundary. The client page is
// stubbed to capture the props it receives.

type Row = Record<string, unknown> | null;

const solarSystemFindUnique = jest.fn<(args?: unknown) => Promise<Row>>();
const factionFindUnique = jest.fn<(args?: unknown) => Promise<Row>>();
const typeFindUnique = jest.fn<(args?: unknown) => Promise<Row>>();
const typeAttributeFindMany =
  jest.fn<(args?: unknown) => Promise<Record<string, unknown>[]>>();
const typeFindMany =
  jest.fn<(args?: unknown) => Promise<Record<string, unknown>[]>>();
const typeEffectFindMany =
  jest.fn<(args?: unknown) => Promise<Record<string, unknown>[]>>();
const metaGroupFindMany =
  jest.fn<(args?: unknown) => Promise<Record<string, unknown>[]>>();
const typeListEntryFindMany =
  jest.fn<(args?: unknown) => Promise<Record<string, unknown>[]>>();
const dogmaEffectFindMany =
  jest.fn<(args?: unknown) => Promise<Record<string, unknown>[]>>();
const dogmaEffectModifierFindMany =
  jest.fn<(args?: unknown) => Promise<Record<string, unknown>[]>>();
const dogmaAttributeFindMany =
  jest.fn<(args?: unknown) => Promise<Record<string, unknown>[]>>();
const dogmaEffectCategoryFindMany =
  jest.fn<(args?: unknown) => Promise<Record<string, unknown>[]>>();

/** Every read of how an item is made, by table. */
const productionFindMany = {
  blueprintProduct: jest.fn<(args?: unknown) => Promise<Row[]>>(),
  blueprintActivity: jest.fn<(args?: unknown) => Promise<Row[]>>(),
  planetSchematicType: jest.fn<(args?: unknown) => Promise<Row[]>>(),
  typeMaterial: jest.fn<(args?: unknown) => Promise<Row[]>>(),
  compressibleType: jest.fn<(args?: unknown) => Promise<Row[]>>(),
};
const mockProductionTable = (table: keyof typeof productionFindMany) => ({
  findMany: (args?: unknown) => productionFindMany[table](args),
});

const insurancePriceFindFirst = jest.fn<(args?: unknown) => Promise<Row>>();

jest.mock("~/lib/db", () => ({
  prisma: {
    solarSystem: { findUnique: (a?: unknown) => solarSystemFindUnique(a) },
    faction: { findUnique: (a?: unknown) => factionFindUnique(a) },
    type: {
      findUnique: (a?: unknown) => typeFindUnique(a),
      findMany: (a?: unknown) => typeFindMany(a),
    },
    typeAttribute: { findMany: (a?: unknown) => typeAttributeFindMany(a) },
    typeEffect: { findMany: (a?: unknown) => typeEffectFindMany(a) },
    metaGroup: { findMany: (a?: unknown) => metaGroupFindMany(a) },
    typeListEntry: { findMany: (a?: unknown) => typeListEntryFindMany(a) },
    dogmaEffect: { findMany: (a?: unknown) => dogmaEffectFindMany(a) },
    dogmaEffectModifier: {
      findMany: (a?: unknown) => dogmaEffectModifierFindMany(a),
    },
    dogmaEffectCategory: {
      findMany: (a?: unknown) => dogmaEffectCategoryFindMany(a),
    },
    dogmaAttribute: { findMany: (a?: unknown) => dogmaAttributeFindMany(a) },
    blueprintProduct: mockProductionTable("blueprintProduct"),
    blueprintActivity: mockProductionTable("blueprintActivity"),
    planetSchematicType: mockProductionTable("planetSchematicType"),
    typeMaterial: mockProductionTable("typeMaterial"),
    compressibleType: mockProductionTable("compressibleType"),
    // No insurance for any item here: a failing read would degrade the page.
    insurancePrice: { findFirst: (a?: unknown) => insurancePriceFindFirst(a) },
  },
}));

// `getTypeData` is a "use cache" function; cacheLife is a no-op here.
jest.mock("next/cache", () => ({
  cacheLife: () => undefined,
  unstable_cacheLife: () => undefined,
  cacheTag: () => undefined,
}));

jest.mock("~/components/PageSkeleton", () => ({ PageSkeleton: () => null }));

// A part the type page renders without keeps that render out of its ISR cache
// with `connection()`.
const connection = jest.fn(() => Promise.resolve());
jest.mock("next/server", () => ({ connection: () => connection() }));

// Each client page is replaced by a stub; the assertions read the props off the
// element the server half produced, so the stub itself renders nothing.
const probe = () => null;
jest.mock("~/app/type/[typeId]/page.client", () => ({
  __esModule: true,
  default: probe,
}));
jest.mock("~/app/system/[systemId]/page.client", () => ({
  __esModule: true,
  default: probe,
}));

/**
 * Run a route's server half: call `Page`, then resolve the async child inside
 * its Suspense boundary and return the props it passed to the client page.
 */
async function runRoute(
  modulePath: string,
  params: Record<string, string>,
): Promise<Record<string, unknown>> {
  const Page = (
    require(modulePath) as {
      default: (p: {
        params: Promise<Record<string, string>>;
      }) => ReactElement<{
        children: ReactElement;
      }>;
    }
  ).default;
  const tree = Page({ params: Promise.resolve(params) });
  const child = tree.props.children;
  const resolved = await (child.type as (p: unknown) => Promise<ReactElement>)(
    child.props,
  );
  // The resolved element is <Probe {...props} />, or the type page's
  // <NuqsAdapter> around it; read the props straight off the probe.
  const element =
    resolved.type === probe
      ? resolved
      : (resolved.props as { children: ReactElement }).children;
  return element.props as Record<string, unknown>;
}

beforeEach(() => {
  solarSystemFindUnique.mockReset();
  factionFindUnique.mockReset().mockResolvedValue({ name: "Caldari State" });
  typeFindUnique.mockReset();
  typeAttributeFindMany.mockReset().mockResolvedValue([]);
  typeFindMany.mockReset().mockResolvedValue([]);
  typeEffectFindMany.mockReset().mockResolvedValue([]);
  metaGroupFindMany.mockReset().mockResolvedValue([]);
  typeListEntryFindMany.mockReset().mockResolvedValue([]);
  dogmaEffectFindMany.mockReset().mockResolvedValue([]);
  dogmaEffectCategoryFindMany.mockReset().mockResolvedValue([]);
  dogmaEffectModifierFindMany.mockReset().mockResolvedValue([]);
  dogmaAttributeFindMany.mockReset().mockResolvedValue([]);
  for (const findMany of Object.values(productionFindMany)) {
    findMany.mockReset().mockResolvedValue([]);
  }
  insurancePriceFindFirst.mockReset().mockResolvedValue(null);
  connection.mockClear();
  globalThis.fetch = jest.fn(() =>
    Promise.resolve({ status: 200, ok: true, json: () => Promise.resolve([]) }),
  ) as unknown as typeof globalThis.fetch;
});

describe("system route server data", () => {
  const columns = {
    name: "Jita",
    securityStatus: "0.945913",
    securityClass: "B",
    star: {
      starId: 40009076,
      typeId: 3796,
      spectralClass: "K2 V",
      temperature: "3953",
    },
    Planet: [
      {
        planetId: 40009077,
        name: "Jita I",
        typeId: 2016,
        _count: { moons: 2, asteroidBelts: 1 },
      },
    ],
    stargates: [
      {
        stargateId: 50001248,
        typeId: 16,
        DestinationStargate: {
          solarSystem: {
            solarSystemId: 30000144,
            name: "Perimeter",
            securityStatus: "0.9531",
          },
        },
      },
      { stargateId: 50001249, typeId: 16, DestinationStargate: null },
    ],
    stations: [
      { stationId: 60003760, name: "Jita IV - Moon 4", typeId: 52678 },
    ],
    luminosity: 1.5,
    radius: 100,
    wormholeClassId: null,
    positionX: 1,
    positionY: 2,
    positionZ: 3,
    factionId: 500001,
    constellation: {
      constellationId: 20000020,
      name: "Kimotoro",
      factionId: null,
      region: { regionId: 10000002, name: "The Forge", factionId: null },
    },
    isHub: true,
    isBorder: null,
    isFringe: false,
    isCorridor: null,
    isInternational: true,
    isRegional: null,
  };

  it("maps the SDE columns onto the client prop, folding position into one object", async () => {
    solarSystemFindUnique.mockResolvedValue(columns);

    const props = await runRoute("~/app/system/[systemId]/page", {
      systemId: "30000142",
    });

    expect(props.systemName).toBe("Jita");
    expect(props.sde).toEqual({
      // Decimal columns become plain numbers: a Decimal cannot cross to the
      // client page.
      securityStatus: 0.945913,
      securityClass: "B",
      constellation: { id: 20000020, name: "Kimotoro" },
      region: { id: 10000002, name: "The Forge" },
      star: {
        starId: 40009076,
        name: "Jita - Star",
        typeId: 3796,
        spectralClass: "K2 V",
        temperature: 3953,
      },
      planets: [
        {
          planetId: 40009077,
          name: "Jita I",
          typeId: 2016,
          moonCount: 2,
          beltCount: 1,
        },
      ],
      stargates: [
        {
          stargateId: 50001248,
          typeId: 16,
          destination: {
            id: 30000144,
            name: "Perimeter",
            securityStatus: 0.9531,
          },
        },
        { stargateId: 50001249, typeId: 16, destination: null },
      ],
      stations: [
        { stationId: 60003760, name: "Jita IV - Moon 4", typeId: 52678 },
      ],
      luminosity: 1.5,
      radius: 100,
      wormholeClassId: null,
      position: { x: 1, y: 2, z: 3 },
      faction: { id: 500001, name: "Caldari State" },
      // Null flags normalize to false — FlagChip takes a plain boolean.
      isHub: true,
      isBorder: false,
      isFringe: false,
      isCorridor: false,
      isInternational: true,
      isRegional: false,
    });
  });

  it("inherits the faction from the constellation, then the region", async () => {
    // Most systems name no faction of their own: New Caldari takes the
    // Caldari State from Kimotoro, and many systems only from their region.
    solarSystemFindUnique.mockResolvedValueOnce({
      ...columns,
      factionId: null,
      constellation: { factionId: 500001, region: { factionId: 500004 } },
    });
    const fromConstellation = await runRoute("~/app/system/[systemId]/page", {
      systemId: "30000142",
    });
    solarSystemFindUnique.mockResolvedValueOnce({
      ...columns,
      factionId: null,
      constellation: { factionId: null, region: { factionId: 500004 } },
    });
    const fromRegion = await runRoute("~/app/system/[systemId]/page", {
      systemId: "30000142",
    });

    expect(fromConstellation.sde).toMatchObject({ faction: { id: 500001 } });
    expect(fromRegion.sde).toMatchObject({ faction: { id: 500004 } });
  });

  it("looks up no faction for a system that has none", async () => {
    solarSystemFindUnique.mockResolvedValue({ ...columns, factionId: null });

    const props = await runRoute("~/app/system/[systemId]/page", {
      systemId: "30000142",
    });

    expect(props.sde).toMatchObject({ faction: null });
    expect(factionFindUnique).not.toHaveBeenCalled();
  });

  it("reports a null position when a coordinate is missing", async () => {
    solarSystemFindUnique.mockResolvedValue({ ...columns, positionZ: null });

    const props = await runRoute("~/app/system/[systemId]/page", {
      systemId: "30000142",
    });

    expect((props.sde as { position: unknown }).position).toBeNull();
  });

  it("404s an unknown system", async () => {
    solarSystemFindUnique.mockResolvedValue(null);
    await expect(
      runRoute("~/app/system/[systemId]/page", { systemId: "30000142" }),
    ).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  });

  it("404s an id that isn't the canonical spelling, without querying", async () => {
    // The route used to render for any `Number()`-coercible id, so
    // `/system/030000142` served Jita under a second URL. It now rejects the
    // spelling outright — one system, one indexable URL.
    await expect(
      runRoute("~/app/system/[systemId]/page", { systemId: "not-a-number" }),
    ).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(solarSystemFindUnique).not.toHaveBeenCalled();
  });

  it("lets a query failure escape instead of treating it as a missing system", async () => {
    solarSystemFindUnique.mockRejectedValue(new Error("connection lost"));
    await expect(
      runRoute("~/app/system/[systemId]/page", { systemId: "30000142" }),
    ).rejects.toThrow("connection lost");
  });
});

describe("type route dogma metadata", () => {
  beforeEach(() => {
    typeFindUnique.mockResolvedValue({
      typeId: 587,
      name: "Rifter",
      description: "A frigate.",
      // The route also selects the group/category the OpenGraph card labels
      // the item with; without them `getTypeData` throws and the page 404s.
      group: { name: "Frigate", category: { name: "Ship" } },
    });
  });

  it("builds the attribute, unit and category maps from one query", async () => {
    typeAttributeFindMany.mockResolvedValue([
      {
        attributeId: 9,
        value: 350,
        type: { radius: 31 },
        attribute: {
          displayName: "Structure Hitpoints",
          name: "hp",
          iconId: 1389,
          unitId: 113,
          attributeCategoryId: 7,
          DogmaUnit: { displayName: "HP", name: "hitpoints" },
          attributeCategory: { name: "Armor" },
        },
      },
    ]);

    const props = await runRoute("~/app/type/[typeId]/page", {
      typeId: "587",
    });

    expect(props.dogmaMeta).toEqual({
      attributes: {
        9: {
          value: 350,
          displayName: "Structure Hitpoints",
          name: "hp",
          iconId: 1389,
          unitId: 113,
          categoryId: 7,
        },
      },
      unitSymbols: { 113: "HP" },
      categoryNames: { 7: "Armor" },
      effects: {},
      effectCategories: {},
    });
  });

  it("takes the radius from the type, whose dogma copy can be stale", async () => {
    const attribute = {
      displayName: "Radius",
      name: "radius",
      iconId: null,
      unitId: null,
      attributeCategoryId: null,
      DogmaUnit: null,
      attributeCategory: null,
    };
    const readRadius = async (radius: number | null) => {
      typeAttributeFindMany.mockResolvedValue([
        { attributeId: 162, value: 1, type: { radius }, attribute },
      ]);
      const props = await runRoute("~/app/type/[typeId]/page", {
        typeId: "587",
      });
      return (
        props.dogmaMeta as { attributes: Record<number, { value: number }> }
      ).attributes[162]?.value;
    };

    expect(await readRadius(1000)).toBe(1000);
    expect(await readRadius(null)).toBe(1);
  });

  it("falls back to the unit's plain name when its symbol is blank", async () => {
    typeAttributeFindMany.mockResolvedValue([
      {
        attributeId: 9,
        value: 350,
        type: { radius: 31 },
        attribute: {
          displayName: null,
          name: "hp",
          iconId: null,
          unitId: 113,
          attributeCategoryId: null,
          DogmaUnit: { displayName: "  ", name: "hitpoints" },
          attributeCategory: null,
        },
      },
    ]);

    const props = await runRoute("~/app/type/[typeId]/page", {
      typeId: "587",
    });

    const meta = props.dogmaMeta as {
      attributes: Record<number, { displayName?: string }>;
      unitSymbols: Record<number, string>;
      categoryNames: Record<number, string>;
    };
    expect(meta.unitSymbols).toEqual({ 113: "hitpoints" });
    // A blank displayName must not leak through as an empty string.
    expect(meta.attributes[9]?.displayName).toBeUndefined();
    expect(meta.categoryNames).toEqual({});
  });

  it("omits a unit entry when the attribute has no unit", async () => {
    typeAttributeFindMany.mockResolvedValue([
      {
        attributeId: 9,
        value: 350,
        type: { radius: 31 },
        attribute: {
          displayName: "Mass",
          name: "mass",
          iconId: null,
          unitId: null,
          attributeCategoryId: null,
          DogmaUnit: null,
          attributeCategory: null,
        },
      },
    ]);

    const props = await runRoute("~/app/type/[typeId]/page", {
      typeId: "587",
    });

    expect((props.dogmaMeta as { unitSymbols: unknown }).unitSymbols).toEqual(
      {},
    );
  });

  it("names each effect and picks CCP's description over ours", async () => {
    typeEffectFindMany.mockResolvedValue([
      {
        effectId: 11,
        isDefault: true,
        effect: {
          name: "loPower",
          displayName: "Low power",
          description: "Requires a low power slot",
          customDescription: "Ignored: CCP wrote one.",
          effectCategoryId: 0,
        },
      },
      {
        effectId: 5189,
        isDefault: false,
        effect: {
          name: "trackingSpeedBonusEffectLasers",
          displayName: null,
          description: "Automatically generated effect",
          customDescription: "Increases the Turret Tracking of lasers.",
        },
      },
      {
        effectId: 16,
        isDefault: false,
        effect: {
          name: "online",
          displayName: "  ",
          description: null,
          customDescription: null,
        },
      },
    ]);

    const props = await runRoute("~/app/type/[typeId]/page", {
      typeId: "587",
    });

    expect((props.dogmaMeta as { effects: unknown }).effects).toEqual({
      11: {
        isDefault: true,
        name: "Low power",
        description: { text: "Requires a low power slot", source: "ccp" },
        categoryId: 0,
      },
      5189: {
        isDefault: false,
        name: "trackingSpeedBonusEffectLasers",
        description: {
          text: "Increases the Turret Tracking of lasers.",
          source: "ai",
        },
      },
      16: { isDefault: false, name: "online", description: undefined },
    });
  });

  it("sends the effect categories to group the effects by", async () => {
    dogmaEffectCategoryFindMany.mockResolvedValue([
      {
        effectCategoryId: 4,
        name: "dgmEffOnline",
        customName: "Online",
        customDescription: "Applies while a module is online.",
      },
    ]);

    const props = await runRoute("~/app/type/[typeId]/page", {
      typeId: "587",
    });

    expect(
      (props.dogmaMeta as { effectCategories: unknown }).effectCategories,
    ).toEqual({
      4: {
        effectCategoryId: 4,
        name: "dgmEffOnline",
        customName: "Online",
        customDescription: "Applies while a module is online.",
      },
    });
  });

  it("degrades to empty metadata when the query fails", async () => {
    typeAttributeFindMany.mockRejectedValue(new Error("connection lost"));

    const props = await runRoute("~/app/type/[typeId]/page", {
      typeId: "587",
    });

    expect(props.dogmaMeta).toEqual({
      attributes: {},
      unitSymbols: {},
      categoryNames: {},
      effects: {},
      effectCategories: {},
    });
    // Served, but kept out of the ISR cache so the next request retries.
    expect(connection).toHaveBeenCalled();
  });
});

describe("type route variations", () => {
  const typeRow = (variationParentTypeId: number | null) => ({
    typeId: 3841,
    name: "Large Shield Extender II",
    description: "",
    variationParentTypeId,
    group: { name: "Shield Extender", category: { name: "Module" } },
  });
  const variationRow = (
    typeId: number,
    name: string,
    metaGroupId: number | null,
    metaLevel: number | null,
  ) => ({ typeId, name, metaGroupId, metaLevel, group: { categoryId: 7 } });

  it("lists the base item's family by meta level, with meta group names", async () => {
    typeFindUnique.mockResolvedValue(typeRow(3839));
    typeFindMany.mockResolvedValue([
      variationRow(31930, "Caldari Navy Large Shield Extender", 4, 8),
      variationRow(3841, "Large Shield Extender II", 2, 5),
      variationRow(3839, "Large Shield Extender I", 1, 0),
      variationRow(99, "Unlevelled Oddity", null, null),
    ]);
    metaGroupFindMany.mockResolvedValue([
      { metaGroupId: 1, name: "Tech I" },
      { metaGroupId: 2, name: "Tech II" },
      { metaGroupId: 4, name: "Faction" },
    ]);

    const props = await runRoute("~/app/type/[typeId]/page", {
      typeId: "3841",
    });

    // Keyed by the base (3839), through the variationParentTypeId index.
    expect(typeFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          isDeleted: false,
          published: true,
          OR: [{ typeId: 3839 }, { variationParentTypeId: 3839 }],
        },
      }),
    );
    expect(metaGroupFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { metaGroupId: { in: [4, 2, 1] } } }),
    );
    expect(props.variations).toEqual([
      {
        typeId: 3839,
        name: "Large Shield Extender I",
        categoryId: 7,
        metaGroupName: "Tech I",
        metaLevel: 0,
      },
      {
        typeId: 99,
        name: "Unlevelled Oddity",
        categoryId: 7,
        metaGroupName: undefined,
        metaLevel: undefined,
      },
      {
        typeId: 3841,
        name: "Large Shield Extender II",
        categoryId: 7,
        metaGroupName: "Tech II",
        metaLevel: 5,
      },
      {
        typeId: 31930,
        name: "Caldari Navy Large Shield Extender",
        categoryId: 7,
        metaGroupName: "Faction",
        metaLevel: 8,
      },
    ]);
  });

  it("treats an item without a parent as the base of its family", async () => {
    typeFindUnique.mockResolvedValue(typeRow(null));

    await runRoute("~/app/type/[typeId]/page", { typeId: "3841" });

    expect(typeFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [{ typeId: 3841 }, { variationParentTypeId: 3841 }],
        }),
      }),
    );
  });

  it("returns nothing, and skips the meta group lookup, for a lone item", async () => {
    typeFindUnique.mockResolvedValue(typeRow(null));
    typeFindMany.mockResolvedValue([
      variationRow(3841, "Large Shield Extender II", 2, 5),
    ]);

    const props = await runRoute("~/app/type/[typeId]/page", {
      typeId: "3841",
    });

    expect(props.variations).toEqual([]);
    expect(metaGroupFindMany).not.toHaveBeenCalled();
  });

  it("hides the tab rather than failing the page when the query fails", async () => {
    typeFindUnique.mockResolvedValue(typeRow(3839));
    typeFindMany.mockRejectedValue(new Error("connection lost"));

    const props = await runRoute("~/app/type/[typeId]/page", {
      typeId: "3841",
    });

    expect(props.variations).toEqual([]);
    expect(props.type).toMatchObject({ name: "Large Shield Extender II" });
    // Served, but kept out of the ISR cache so the next request retries.
    expect(connection).toHaveBeenCalled();
  });
});

describe("type route type lists", () => {
  const typeRow = {
    typeId: 670,
    name: "Capsule",
    description: "",
    variationParentTypeId: null,
    groupId: 29,
    group: { name: "Capsule", categoryId: 6, category: { name: "Ship" } },
  };
  const rule = (
    typeListId: number,
    included: boolean,
    refType: string,
    refId: number,
    name: string,
  ) => ({
    typeListId,
    included,
    refType,
    refId,
    typeList: { name, displayName: null, isDeleted: false },
  });

  it("looks up rules naming the type, its group or its category", async () => {
    typeFindUnique.mockResolvedValue(typeRow);
    typeListEntryFindMany.mockResolvedValue([
      rule(10, true, "category", 6, "KillreportEligable"),
      rule(41, true, "category", 6, "Ships only - NOT Capsules"),
      rule(41, false, "group", 29, "Ships only - NOT Capsules"),
      rule(99, false, "type", 670, "OnlyExcludes"),
    ]);

    const props = await runRoute("~/app/type/[typeId]/page", {
      typeId: "670",
    });

    expect(typeListEntryFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          isDeleted: false,
          OR: [
            { refType: "type", refId: 670 },
            { refType: "group", refId: 29 },
            { refType: "category", refId: 6 },
          ],
        },
      }),
    );
    // A member, an included-then-excluded list, and no row for a list that
    // only ever excluded it.
    expect(props.typeLists).toEqual([
      {
        typeListId: 10,
        name: "KillreportEligable",
        displayName: null,
        includedBy: ["category"],
        excludedBy: [],
      },
      {
        typeListId: 41,
        name: "Ships only - NOT Capsules",
        displayName: null,
        includedBy: ["category"],
        excludedBy: ["group"],
      },
    ]);
  });

  it("hides the tab rather than failing the page when the query fails", async () => {
    typeFindUnique.mockResolvedValue(typeRow);
    typeListEntryFindMany.mockRejectedValue(new Error("connection lost"));

    const props = await runRoute("~/app/type/[typeId]/page", {
      typeId: "670",
    });

    expect(props.typeLists).toEqual([]);
    expect(props.type).toMatchObject({ name: "Capsule" });
    // Served, but kept out of the ISR cache so the next request retries.
    expect(connection).toHaveBeenCalled();
  });
});

describe("type route NPC combat stats", () => {
  const typeRow = (categoryId: number) => ({
    typeId: 3484,
    name: "Citizen Astur",
    description: "",
    variationParentTypeId: null,
    groupId: 1056,
    group: {
      name: "Incursion Sansha's Nation Battleship",
      categoryId,
      category: { name: "Entity" },
    },
  });
  // The combat read selects `value`; the dogma-metadata read selects the
  // attribute's presentation instead and gets no rows here.
  const statRows = (where: { typeId: { in: number[] } }) =>
    where.typeId.in.includes(3484)
      ? [
          { typeId: 3484, attributeId: 263, value: 41800 },
          { typeId: 3484, attributeId: 271, value: 0.32 },
          { typeId: 3484, attributeId: 507, value: 2210 },
          { typeId: 3484, attributeId: 212, value: 10 },
          { typeId: 3484, attributeId: 506, value: 5500 },
        ]
      : [
          { typeId: 2210, attributeId: 116, value: 225 },
          { typeId: 2210, attributeId: 117, value: 225 },
        ];
  const mockAttributes = () =>
    typeAttributeFindMany.mockImplementation((args) => {
      const query = args as {
        select: Record<string, unknown>;
        where: { typeId: number | { in: number[] } };
      };
      if (!("value" in query.select) || typeof query.where.typeId === "number")
        return Promise.resolve([]);
      return Promise.resolve(
        statRows(query.where as { typeId: { in: number[] } }),
      );
    });

  it("computes an NPC's damage, with its missile's, and hit points", async () => {
    typeFindUnique.mockResolvedValue(typeRow(11));
    mockAttributes();

    const props = await runRoute("~/app/type/[typeId]/page", {
      typeId: "3484",
    });

    const stats = props.npcStats as {
      alpha: Record<string, number>;
      shield: { hp: number; ehp: number };
    };
    expect(stats.alpha).toEqual({
      em: 0,
      thermal: 0,
      kinetic: 2250,
      explosive: 2250,
    });
    expect(stats.shield.hp).toBe(41800);
  });

  it("computes a drone's, with what its effects say it does", async () => {
    typeFindUnique.mockResolvedValue({
      ...typeRow(18),
      typeId: 23536,
      name: "Berserker SW-900",
    });
    typeAttributeFindMany.mockImplementation((args) => {
      const query = args as { select: Record<string, unknown> };
      return Promise.resolve(
        "value" in query.select
          ? [
              { typeId: 23536, attributeId: 9, value: 235 },
              { typeId: 23536, attributeId: 20, value: -20 },
              { typeId: 23536, attributeId: 54, value: 10000 },
              { typeId: 23536, attributeId: 73, value: 5000 },
            ]
          : [],
      );
    });
    typeEffectFindMany.mockResolvedValue([{ typeId: 23536, effectId: 6690 }]);
    // What the SDE says the web effect reads: a drone's generic range and
    // duration.
    dogmaEffectFindMany.mockResolvedValue([
      {
        effectId: 6690,
        name: "remoteWebifierEntity",
        isOffensive: true,
        isAssistance: false,
        rangeAttributeId: 54,
        falloffAttributeId: null,
        durationAttributeId: 73,
      },
    ]);

    const props = await runRoute("~/app/type/[typeId]/page", {
      typeId: "23536",
    });

    const stats = props.npcStats as { ewar: { label: string }[] };
    expect(stats.ewar.map((e) => e.label)).toEqual(["Stasis Webifier"]);
  });

  it("leaves out a drone that neither shoots nor does anything else", async () => {
    // A mutated drone's template: hit points, but no weapon and no effect.
    typeFindUnique.mockResolvedValue(typeRow(18));
    typeAttributeFindMany.mockImplementation((args) => {
      const query = args as { select: Record<string, unknown> };
      return Promise.resolve(
        "value" in query.select
          ? [{ typeId: 3484, attributeId: 9, value: 100 }]
          : [],
      );
    });

    const props = await runRoute("~/app/type/[typeId]/page", {
      typeId: "3484",
    });

    expect(props.npcStats).toBeNull();
  });

  it("leaves anything that is not an NPC without combat stats", async () => {
    typeFindUnique.mockResolvedValue(typeRow(6));
    mockAttributes();

    const props = await runRoute("~/app/type/[typeId]/page", {
      typeId: "3484",
    });

    expect(props.npcStats).toBeNull();
  });

  it("drops the combat stats when the query fails", async () => {
    typeFindUnique.mockResolvedValue(typeRow(11));
    typeAttributeFindMany.mockRejectedValue(new Error("connection lost"));

    const props = await runRoute("~/app/type/[typeId]/page", {
      typeId: "3484",
    });

    expect(props.npcStats).toBeNull();
    expect(connection).toHaveBeenCalled();
  });
});

describe("type route item row", () => {
  const rifter = {
    typeId: 587,
    name: "Rifter",
    description: "A frigate.",
    published: true,
    volume: 27289,
    packagedVolume: 2500,
    capacity: 140,
    mass: 1067000,
    radius: 31,
    portionSize: 1,
    marketGroup: { marketGroupId: 64, name: "Minmatar" },
    variationParentTypeId: null,
    groupId: 25,
    group: { name: "Frigate", categoryId: 6, category: { name: "Ship" } },
  };

  it("caches a complete render: nothing degraded, so no connection()", async () => {
    typeFindUnique.mockResolvedValue(rifter);

    const props = await runRoute("~/app/type/[typeId]/page", {
      typeId: "587",
    });

    // What only our database can give a crawler: ESI's robots.txt bars it.
    expect(props.type).toEqual({
      typeId: 587,
      name: "Rifter",
      description: "A frigate.",
      published: true,
      volume: 27289,
      packagedVolume: 2500,
      capacity: 140,
      mass: 1067000,
      radius: 31,
      portionSize: 1,
      group: { id: 25, name: "Frigate" },
      category: { id: 6, name: "Ship" },
      marketGroup: { id: 64, name: "Minmatar" },
    });
    expect(connection).not.toHaveBeenCalled();
  });

  // The insurance read is hourly, and the page revalidates on its shortest
  // read: asking for every item would re-render each item page hourly.
  it("reads insurance prices for ships only", async () => {
    typeFindUnique.mockResolvedValue(rifter);
    await runRoute("~/app/type/[typeId]/page", { typeId: "587" });
    expect(insurancePriceFindFirst).toHaveBeenCalledTimes(1);

    insurancePriceFindFirst.mockClear();
    typeFindUnique.mockResolvedValue({
      ...rifter,
      typeId: 34,
      name: "Tritanium",
      groupId: 18,
      group: { name: "Mineral", categoryId: 4, category: { name: "Material" } },
    });
    const props = await runRoute("~/app/type/[typeId]/page", { typeId: "34" });
    expect(insurancePriceFindFirst).not.toHaveBeenCalled();
    expect(props.insurance).toBeNull();
  });

  it("leaves the Production tab out, uncached, when its read fails", async () => {
    typeFindUnique.mockResolvedValue(rifter);
    productionFindMany.typeMaterial.mockRejectedValue(new Error("down"));

    const props = await runRoute("~/app/type/[typeId]/page", {
      typeId: "587",
    });

    expect(props.production).toMatchObject({ recipes: {}, activities: [] });
    expect(connection).toHaveBeenCalled();
  });

  it("404s an item the SDE does not have", async () => {
    typeFindUnique.mockResolvedValue(null);

    await expect(
      runRoute("~/app/type/[typeId]/page", { typeId: "587" }),
    ).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  });

  // The page is cached whole (ISR), and a notFound() is stored like any page:
  // the old catch would have served a 404 for as long as the cache kept it.
  it("lets a query failure escape instead of treating it as a missing item", async () => {
    typeFindUnique.mockRejectedValue(new Error("connection lost"));

    await expect(
      runRoute("~/app/type/[typeId]/page", { typeId: "587" }),
    ).rejects.toThrow("connection lost");
  });

  it("lists a placeholder id that 404s without a query, for ISR", async () => {
    const { generateStaticParams } = require("~/app/type/[typeId]/page") as {
      generateStaticParams: () => { typeId: string }[];
    };
    const params = generateStaticParams();
    expect(params).toEqual([{ typeId: "0" }]);

    await expect(
      runRoute("~/app/type/[typeId]/page", params[0]!),
    ).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(typeFindUnique).not.toHaveBeenCalled();
  });
});
