import { describe, expect, it, jest } from "@jest/globals";

import type { InteractionDeps } from "../interactions";
import type { Interaction } from "../types";
import { GLOBAL_COMMANDS } from "../commands";
import { handleInteraction } from "../interactions";
import { parseChoiceValue, search, searchChoices } from "../search";
import {
  ApplicationCommandOptionType,
  ApplicationIntegrationType,
  EPHEMERAL,
  InteractionContextType,
  InteractionResponseType,
  InteractionType,
} from "../types";

type Row = Record<string, unknown>;

/** A table whose findMany answers by the filter it is given. */
const table = (
  idKey: string,
  rows: { id: number; name: string }[],
  record?: Row,
) => ({
  findMany: jest.fn(
    (args: {
      where: {
        name: { startsWith?: string; contains?: string };
      };
      take: number;
    }) => {
      const { startsWith, contains } = args.where.name;
      const matches = rows.filter(({ name }) => {
        const lower = name.toLowerCase();
        return startsWith !== undefined
          ? lower.startsWith(startsWith.toLowerCase())
          : lower.includes((contains ?? "").toLowerCase());
      });
      return Promise.resolve(
        matches
          .slice(0, args.take)
          .map(({ id, name }) => ({ [idKey]: id, name })),
      );
    },
  ),
  findUnique: jest.fn((_args: unknown) => Promise.resolve(record ?? null)),
});

const jita = {
  solarSystemId: 30000142,
  name: "Jita",
  securityStatus: 0.9459,
  constellation: {
    constellationId: 20000020,
    name: "Kimotoro",
    region: { regionId: 10000002, name: "The Forge" },
  },
};

const setup = () => {
  const db = {
    type: table("typeId", [
      { id: 587, name: "Rifter" },
      { id: 33697, name: "Prospect" },
    ]),
    solarSystem: table(
      "solarSystemId",
      [
        { id: 30000142, name: "Jita" },
        { id: 30002187, name: "Amarr" },
      ],
      jita,
    ),
    constellation: table("constellationId", [
      { id: 20000020, name: "Kimotoro" },
    ]),
    region: table("regionId", [{ id: 10000002, name: "The Forge" }]),
    alliance: table("allianceId", [
      { id: 99000001, name: "Jita Holding Alliance" },
    ]),
    faction: table("factionId", [{ id: 500001, name: "Caldari State" }]),
    station: table("stationId", [
      {
        id: 60003760,
        name: "Jita IV - Moon 4 - Caldari Navy Assembly Plant",
      },
      { id: 60008494, name: "Amarr VIII (Oris) - Emperor Family Academy" },
    ]),
  };
  const deps = {
    db: { ...db, discordNotificationRoute: {} },
    rest: { createMessage: jest.fn() },
    notify: jest.fn(),
    adminUserIds: new Set<string>(),
    siteUrl: "https://www.jita.space",
    onError: jest.fn(),
  } as unknown as InteractionDeps;
  return { db, deps };
};

const autocomplete = (value: string): Interaction => ({
  id: "i",
  token: "t",
  type: InteractionType.ApplicationCommandAutocomplete,
  data: {
    id: "cmd",
    name: "search",
    options: [
      {
        name: "query",
        type: ApplicationCommandOptionType.String,
        value,
        focused: true,
      },
    ],
  },
});

const command = (value: string): Interaction => ({
  id: "i",
  token: "t",
  type: InteractionType.ApplicationCommand,
  user: { id: "someone", username: "u" },
  data: {
    id: "cmd",
    name: "search",
    options: [
      { name: "query", type: ApplicationCommandOptionType.String, value },
    ],
  },
});

describe("search", () => {
  it("ranks an exact name first, then shorter names, across categories", async () => {
    const { db } = setup();
    const results = await search(db as never, "jita");
    expect(results.map((r) => `${r.category}:${r.name}`)).toEqual([
      "system:Jita",
      "alliance:Jita Holding Alliance",
      "station:Jita IV - Moon 4 - Caldari Navy Assembly Plant",
    ]);
  });

  it("adds names that only contain the query after those that start with it", async () => {
    const { db } = setup();
    const results = await search(db as never, "amarr");
    expect(results.map((r) => r.name)).toEqual([
      "Amarr",
      "Amarr VIII (Oris) - Emperor Family Academy",
    ]);
    const contains = await search(db as never, "forge");
    expect(contains.map((r) => r.name)).toEqual(["The Forge"]);
    expect(db.region.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          isDeleted: false,
          name: { contains: "forge", mode: "insensitive" },
        },
      }),
    );
  });

  it("does not repeat a prefix match among the contains matches", async () => {
    const { db } = setup();
    const results = await search(db as never, "jita");
    const values = results.map((r) => `${r.category}:${r.id}`);
    expect(new Set(values).size).toBe(values.length);
  });

  it("only searches published, live items", async () => {
    const { db } = setup();
    await search(db as never, "rif");
    expect(db.type.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          published: true,
          isDeleted: false,
          name: { startsWith: "rif", mode: "insensitive" },
        },
      }),
    );
  });

  it("asks nothing for a one-letter query", async () => {
    const { db } = setup();
    expect(await search(db as never, " j ")).toEqual([]);
    expect(db.type.findMany).not.toHaveBeenCalled();
  });

  it("stops at the limit", async () => {
    const { db } = setup();
    expect(await search(db as never, "ar", 2)).toHaveLength(2);
  });
});

describe("searchChoices", () => {
  it("labels each choice and encodes its category and id", () => {
    expect(
      searchChoices([{ category: "system", id: 30000142, name: "Jita" }]),
    ).toEqual([{ name: "Jita · Solar system", value: "system:30000142" }]);
  });

  it("keeps names within Discord's 100 characters, label included", () => {
    const [choice] = searchChoices([
      { category: "station", id: 1, name: "x".repeat(150) },
    ]);
    expect(choice?.name).toHaveLength(100);
    expect(choice?.name.endsWith("… · Station")).toBe(true);
  });
});

describe("parseChoiceValue", () => {
  it("reads a choice's value", () => {
    expect(parseChoiceValue("station:60003760")).toEqual({
      category: "station",
      id: 60003760,
    });
  });

  it("treats anything else as typed text", () => {
    expect(parseChoiceValue("Jita")).toBeNull();
    expect(parseChoiceValue("character:90000001")).toBeNull();
    expect(parseChoiceValue("constructor:1")).toBeNull();
    expect(parseChoiceValue("system:")).toBeNull();
  });
});

describe("/search", () => {
  it("is registered globally, for servers, DMs and user installs", () => {
    const definition = GLOBAL_COMMANDS.find((c) => c.name === "search");
    expect(definition).toMatchObject({
      contexts: [
        InteractionContextType.Guild,
        InteractionContextType.BotDm,
        InteractionContextType.PrivateChannel,
      ],
      integration_types: [
        ApplicationIntegrationType.GuildInstall,
        ApplicationIntegrationType.UserInstall,
      ],
      options: [{ name: "query", required: true, autocomplete: true }],
    });
    expect(GLOBAL_COMMANDS.map((c) => c.name)).toContain("type");
  });

  it("suggests matches as the user types", async () => {
    const { deps } = setup();
    const response = await handleInteraction(autocomplete("jita"), deps);
    expect(response).toMatchObject({
      type: InteractionResponseType.ApplicationCommandAutocompleteResult,
      data: {
        choices: [
          { name: "Jita · Solar system", value: "system:30000142" },
          {
            name: "Jita Holding Alliance · Alliance",
            value: "alliance:99000001",
          },
          {
            name: "Jita IV - Moon 4 - Caldari Navy Assembly Plant · Station",
            value: "station:60003760",
          },
        ],
      },
    });
  });

  it("suggests nothing, rather than failing, when the database is down", async () => {
    const { deps, db } = setup();
    db.station.findMany.mockRejectedValue(new Error("down"));
    const response = await handleInteraction(autocomplete("jita"), deps);
    expect(response).toEqual({
      type: InteractionResponseType.ApplicationCommandAutocompleteResult,
      data: { choices: [] },
    });
    expect(deps.onError).toHaveBeenCalled();
  });

  it("replies with the entity picked from the suggestions", async () => {
    const { deps, db } = setup();
    const response = await handleInteraction(command("system:30000142"), deps);
    expect(db.solarSystem.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { solarSystemId: 30000142 } }),
    );
    expect(db.solarSystem.findMany).not.toHaveBeenCalled();
    expect(response).toMatchObject({
      type: InteractionResponseType.ChannelMessageWithSource,
      data: {
        embeds: [
          {
            title: "Jita",
            url: "https://www.jita.space/system/30000142",
            fields: [
              { name: "Security", value: "0.9" },
              {
                name: "Constellation",
                value:
                  "[Kimotoro](https://www.jita.space/constellation/20000020)",
              },
              {
                name: "Region",
                value: "[The Forge](https://www.jita.space/region/10000002)",
              },
            ],
          },
        ],
      },
    });
    expect("data" in response && response.data).not.toHaveProperty(
      "flags",
      EPHEMERAL,
    );
  });

  it("replies with the best match for typed text", async () => {
    const { deps, db } = setup();
    const response = await handleInteraction(command("JITA"), deps);
    expect(db.solarSystem.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { solarSystemId: 30000142 } }),
    );
    expect(response).toMatchObject({ data: { embeds: [{ title: "Jita" }] } });
  });

  it("searches the text when a picked id no longer exists", async () => {
    const { deps, db } = setup();
    db.region.findUnique.mockResolvedValueOnce(null);
    const response = await handleInteraction(command("region:1"), deps);
    expect(response).toMatchObject({ data: { flags: EPHEMERAL } });
    expect(
      "data" in response && "content" in response.data && response.data.content,
    ).toContain("Nothing found for");
  });

  it("says so, privately, when nothing matches", async () => {
    const { deps } = setup();
    const response = await handleInteraction(command("zzzz"), deps);
    expect(response).toMatchObject({
      data: { flags: EPHEMERAL, content: "Nothing found for “zzzz”." },
    });
  });
});

describe("each category's reply", () => {
  const records = {
    type: {
      typeId: 587,
      name: "Rifter",
      description: "",
      group: { name: "Frigate", category: { name: "Ship" } },
    },
    system: jita,
    constellation: {
      constellationId: 20000020,
      name: "Kimotoro",
      region: { regionId: 10000002, name: "The Forge" },
      _count: { solarSystems: 7 },
    },
    region: {
      regionId: 10000002,
      name: "The Forge",
      description: null,
      _count: { constellations: 13 },
    },
    alliance: {
      allianceId: 99000001,
      name: "Jita Holding Alliance",
      ticker: "JHA",
      dateFounded: new Date("2010-01-01T00:00:00Z"),
      executorCorporation: { corporationId: 98000001, name: "Exec Corp" },
      _count: { memberCorporations: 2 },
    },
    faction: {
      factionId: 500001,
      name: "Caldari State",
      description: "A state.",
      corporationId: 1000035,
      solarSystem: { solarSystemId: 30000145, name: "New Caldari" },
    },
    station: {
      stationId: 60003760,
      name: "Jita IV - Moon 4 - Caldari Navy Assembly Plant",
      typeId: 1529,
      solarSystem: { solarSystemId: 30000142, name: "Jita" },
      owner: { corporationId: 1000035, name: "Caldari Navy" },
    },
  };
  const tables = {
    type: "type",
    system: "solarSystem",
    constellation: "constellation",
    region: "region",
    alliance: "alliance",
    faction: "faction",
    station: "station",
  } as const;
  const routes = {
    type: "type/587",
    system: "system/30000142",
    constellation: "constellation/20000020",
    region: "region/10000002",
    alliance: "alliance/99000001",
    faction: "faction/500001",
    station: "station/60003760",
  } as const;

  it.each(Object.keys(tables) as (keyof typeof tables)[])(
    "%s links its page",
    async (category) => {
      const { deps, db } = setup();
      db[tables[category]].findUnique.mockResolvedValueOnce(records[category]);
      const id = routes[category].split("/")[1];
      const response = await handleInteraction(
        command(`${category}:${id}`),
        deps,
      );
      expect(response).toMatchObject({
        data: {
          embeds: [{ url: `https://www.jita.space/${routes[category]}` }],
        },
      });
    },
  );
});
