import "@testing-library/jest-dom/jest-globals";

import { beforeAll, describe, expect, it, jest } from "@jest/globals";
import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";

import type * as ProductionTabModule from "~/app/type/[typeId]/ProductionTab";
import type { ProductionRecipe, TypeProduction } from "~/lib/production";
import { layoutDiagram } from "~/components/ProductionDiagram";
import {
  buildProductionChain,
  describeChainNode,
  emptyTypeProduction,
  hasProduction,
} from "~/lib/production";

jest.mock("@jitaspace/eve-components", () => ({
  EveEntityAvatar: () => null,
  EveEntityName: () => null,
  TypeAvatar: () => null,
}));

const load = () =>
  require("~/app/type/[typeId]/ProductionTab") as typeof ProductionTabModule;

const WOLF = 11371;
const WOLF_BLUEPRINT = 11372;
const RIFTER = 587;
const RIFTER_BLUEPRINT = 691;
const TRITANIUM = 34;
const FERNITE = 16656;
const FORMULA = 46200;

const recipe = (
  inputs: [typeId: number, quantity: number][],
  rest: Partial<ProductionRecipe> = {},
): ProductionRecipe => ({
  method: "manufacturing",
  blueprintTypeId: null,
  time: 6000,
  quantity: 1,
  inputs: inputs.map(([typeId, quantity]) => ({ typeId, quantity })),
  skills: [],
  ...rest,
});

/** A Wolf from a Rifter and Fernite Alloy; both need Tritanium. */
const wolf: TypeProduction = {
  ...emptyTypeProduction,
  recipes: {
    [WOLF]: recipe(
      [
        [RIFTER, 1],
        [FERNITE, 900],
        [TRITANIUM, 5],
      ],
      {
        blueprintTypeId: WOLF_BLUEPRINT,
        time: 120_000,
        skills: [{ typeId: 3380, level: 5 }],
      },
    ),
    [RIFTER]: recipe([[TRITANIUM, 32_000]], {
      blueprintTypeId: RIFTER_BLUEPRINT,
    }),
    [FERNITE]: recipe([[TRITANIUM, 100]], {
      method: "reaction",
      blueprintTypeId: FORMULA,
      time: 10_800,
      quantity: 200,
    }),
  },
  names: {
    [WOLF]: "Wolf",
    [WOLF_BLUEPRINT]: "Wolf Blueprint",
    [RIFTER]: "Rifter",
    [RIFTER_BLUEPRINT]: "Rifter Blueprint",
    [TRITANIUM]: "Tritanium",
    [FERNITE]: "Fernite Alloy",
    3380: "Industry",
    20172: "Datacore",
  },
};

const show = (typeId: number, production: TypeProduction) => {
  const { ProductionTab } = load();
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MantineProvider>
        <ProductionTab typeId={typeId} production={production} />
      </MantineProvider>
    </QueryClientProvider>,
  );
};

beforeAll(() => {
  // jsdom has no layout, so it leaves this out.
  Element.prototype.scrollIntoView = jest.fn();
});

describe("buildProductionChain", () => {
  const chain = buildProductionChain(WOLF, wolf);

  it("puts each item one step before the first thing that needs it", () => {
    const stepsLeft = Object.fromEntries(
      [...chain.values()].map((node) => [node.name, node.stepsLeft]),
    );
    // Tritanium goes straight into the Wolf too, but the Rifter needs it first.
    expect(stepsLeft).toEqual({
      Wolf: 0,
      Rifter: 1,
      "Fernite Alloy": 1,
      Tritanium: 2,
    });
    expect(chain.get(TRITANIUM)?.targets.toSorted((a, b) => a - b)).toEqual([
      RIFTER,
      WOLF,
      FERNITE,
    ]);
  });

  it("is empty for an item nothing makes", () => {
    expect(buildProductionChain(TRITANIUM, wolf).size).toBe(0);
  });

  it("ends even if the data goes round in a loop", () => {
    const loop = buildProductionChain(1, {
      recipes: { 1: recipe([[2, 1]]), 2: recipe([[1, 1]]) },
      names: {},
    });
    expect([...loop.keys()]).toEqual([1, 2]);
    expect(loop.get(2)?.name).toBe("#2");
  });

  it("puts an item's place into words", () => {
    const describeId = (typeId: number) => {
      const node = chain.get(typeId);
      return node && describeChainNode(node, chain);
    };
    expect(describeId(RIFTER)).toBe(
      "1 made from 32000 Tritanium in 1 h 40 min. Used in Wolf.",
    );
    expect(describeId(TRITANIUM)).toMatch(/^Raw material\. Used in /);
    expect(describeId(WOLF)).not.toContain("Used in");
  });
});

describe("layoutDiagram", () => {
  it("gives the lines from one box a single way past a column", () => {
    const node = (typeId: number, targets: number[]) => ({
      typeId,
      name: `Item ${typeId}`,
      sources: [],
      targets,
    });
    const column = (id: string) => ({ id, title: id, x: 0, width: 1 });
    const { edges } = layoutDiagram([
      { column: column("a"), nodes: [node(1, [3, 4])] },
      { column: column("b"), nodes: [node(2, [])] },
      { column: column("c"), nodes: [node(3, []), node(4, [])] },
    ]);
    expect(edges).toHaveLength(2);
    const [first, second] = edges.map((edge) => edge.points[1]);
    expect(first).toEqual(second);
  });
});

describe("hasProduction", () => {
  it.each([
    ["recipes", { 1: recipe([]) }],
    [
      "activities",
      [{ kind: "copying", time: 1, materials: [], products: [], skills: [] }],
    ],
    ["compressedFrom", [1]],
    ["mutation", { sources: [], mutaplasmids: [] }],
    ["planets", [{ typeId: 1, name: "Gas" }]],
  ])("is true with %s alone", (key, value) => {
    expect(hasProduction({ ...emptyTypeProduction, [key]: value })).toBe(true);
  });

  it("is false with nothing", () => {
    expect(hasProduction(emptyTypeProduction)).toBe(false);
  });
});

describe("ProductionTab", () => {
  it("shows the recipe, its blueprint and skills", () => {
    show(WOLF, wolf);
    expect(
      screen.getByRole("heading", { name: "Manufacturing" }),
    ).toBeInTheDocument();
    // Once on the card, once in the diagram's words for the finished item.
    expect(screen.getAllByText(/in 1 d 9 h 20 min/)).toHaveLength(2);
    expect(
      screen.getByRole("link", { name: "Wolf Blueprint" }),
    ).toHaveAttribute("href", `/type/${WOLF_BLUEPRINT}`);
    expect(screen.getByRole("link", { name: "Industry" })).toBeInTheDocument();
    expect(screen.getByText(/900 ×/)).toBeInTheDocument();
  });

  it("draws no chain for an item that is its own only material", () => {
    const SILO = 14343;
    show(SILO, {
      ...emptyTypeProduction,
      recipes: { [SILO]: recipe([[SILO, 1]], { time: 18_000 }) },
      names: { [SILO]: "Silo" },
    });
    expect(screen.getByRole("link", { name: "Silo" })).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Production chain" }),
    ).toBeNull();
  });

  it("draws the chain, and follows the chosen item through it", () => {
    show(WOLF, wolf);
    const step = (name: string) =>
      within(screen.getByRole("list", { name }))
        .getAllByRole("button")
        .map((button) => button.textContent);
    expect(step("Step 1")).toEqual(["Tritanium"]);
    expect(step("Step 2").toSorted()).toEqual(["Fernite Alloy", "Rifter"]);
    expect(step("Result")).toEqual(["Wolf"]);

    const box = (name: string) =>
      screen
        .getAllByRole("button", { name })
        .find((button) => button.hasAttribute("aria-pressed"));
    const fernite = box("Fernite Alloy");
    if (!fernite) throw new Error("no box");
    fireEvent.click(fernite);

    expect(fernite).toHaveAttribute("aria-pressed", "true");
    expect(box("Tritanium")).toHaveAttribute("data-state", "upstream");
    expect(box("Wolf")).toHaveAttribute("data-state", "downstream");
    expect(box("Rifter")).toHaveAttribute("data-state", "faded");

    const panel = screen.getByRole("region", { name: "Fernite Alloy" });
    expect(panel).toHaveTextContent("Reaction");
    expect(panel).toHaveTextContent("Makes 200 in 3 h");
    expect(panel).toHaveTextContent("100 × Tritanium");
    expect(
      within(panel).getByRole("link", { name: "Reaction formula" }),
    ).toHaveAttribute("href", `/type/${FORMULA}`);

    // The panel's buttons move along the chain.
    fireEvent.click(within(panel).getByRole("button", { name: "Tritanium" }));
    expect(screen.getByRole("region")).toHaveTextContent("Raw material");
    fireEvent.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("links a planetary commodity to the schematics page", () => {
    show(3645, {
      ...emptyTypeProduction,
      recipes: { 3645: recipe([[2268, 3000]], { method: "planetary" }) },
      names: { 3645: "Water", 2268: "Aqueous Liquids" },
    });
    expect(
      screen.getByRole("heading", { name: "Planetary industry" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "See it among all schematics" }),
    ).toHaveAttribute("href", "/planetary-interaction/schematics?item=3645");
  });

  it("says what a blueprint is for, what it makes first", () => {
    const activity = { materials: [], products: [], skills: [] };
    show(RIFTER_BLUEPRINT, {
      ...wolf,
      recipes: {},
      activities: [
        { ...activity, kind: "research_time", time: 2100 },
        { ...activity, kind: "copying", time: 4800 },
        {
          ...activity,
          kind: "invention",
          time: 63_900,
          materials: [{ typeId: 20172, quantity: 2 }],
          products: [
            { typeId: WOLF_BLUEPRINT, quantity: 1, probability: 0.3 },
            { typeId: 11401, quantity: 1, probability: null },
          ],
        },
        {
          ...activity,
          kind: "manufacturing",
          time: 6000,
          products: [{ typeId: RIFTER, quantity: 1, probability: null }],
        },
      ],
    });
    expect(
      screen
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual([
      "Manufacturing",
      "Invention",
      "Copying",
      "Time efficiency research",
    ]);
    expect(screen.getByText("Makes one of")).toBeInTheDocument();
    expect(screen.getByText("1-run copy, 30% base chance")).toBeInTheDocument();
    expect(screen.getByText("35 min for the first level")).toBeInTheDocument();
    // An item we have no name for still gets a link.
    expect(screen.getByRole("link", { name: "#11401" })).toBeInTheDocument();
  });

  it("lists every way to invent a blueprint", () => {
    const invention = {
      sourceTypeId: RIFTER_BLUEPRINT,
      runs: 1,
      probability: 0.3,
      time: 63_900,
      materials: [{ typeId: 20172, quantity: 2 }],
      skills: [],
    };
    const { unmount } = show(WOLF, { ...wolf, inventions: [invention] });
    expect(
      screen.getByRole("heading", { name: "Inventing the blueprint" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("30% base chance of a 1-run copy in 17 h 45 min"),
    ).toBeInTheDocument();
    unmount();

    show(WOLF_BLUEPRINT, {
      ...wolf,
      recipes: {},
      inventions: [invention, { ...invention, sourceTypeId: 1 }],
    });
    expect(
      screen.getByRole("heading", { name: "Invented from" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Any one of these works/)).toBeInTheDocument();
  });

  it("ranks reprocessing sources by what a cubic metre yields", () => {
    const source = { groupName: "Ore", quantity: 400, portionSize: 100 };
    show(TRITANIUM, {
      ...emptyTypeProduction,
      reprocessedFrom: [
        { ...source, typeId: 1, volume: 16, quantity: 48_000 },
        { ...source, typeId: 2, volume: 0.1 },
        { ...source, typeId: 3, volume: null },
        { ...source, typeId: 4, volume: 1000, quantity: 1, portionSize: 1 },
      ],
      names: {
        1: "Spodumain",
        2: "Veldspar",
        3: "Unknown Rock",
        4: "Blue Ice",
      },
    });
    const rows = screen.getAllByRole("row").map((row) => row.textContent);
    const find = (name: string) =>
      rows.findIndex((text) => text.includes(name));
    expect(rows[find("Veldspar")]).toContain("400 from 100");
    expect(rows[find("Veldspar")]).toContain("40");
    // A tiny yield is still a yield.
    expect(rows[find("Blue Ice")]).toContain("0.001");
    expect(find("Veldspar")).toBeLessThan(find("Spodumain"));
    expect(find("Spodumain")).toBeLessThan(find("Unknown Rock"));
  });

  it("shows planets, compression and mutation", () => {
    show(1, {
      ...emptyTypeProduction,
      planets: [{ typeId: 2016, name: "Barren" }],
      compressedFrom: [1230],
      mutation: { sources: [527, 526], mutaplasmids: [47700] },
      names: {
        1230: "Veldspar",
        526: "Stasis Webifier I",
        527: "Stasis Webifier II",
        47700: "Unstable Mutaplasmid",
      },
    });
    for (const name of [
      "Barren",
      "Veldspar",
      "Stasis Webifier I",
      "Stasis Webifier II",
      "Unstable Mutaplasmid",
    ]) {
      expect(screen.getByRole("link", { name })).toBeInTheDocument();
    }
    expect(
      screen.getByRole("link", { name: "See what it is refined into" }),
    ).toHaveAttribute("href", "/planetary-interaction/schematics?item=1");
  });
});
