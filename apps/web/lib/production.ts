import type { DiagramNode } from "~/components/ProductionDiagram/graph";
import {
  formatCycleTime,
  formatList,
} from "~/components/ProductionDiagram/graph";

/** An amount of one item. */
export interface ItemAmount {
  typeId: number;
  quantity: number;
}

export interface RequiredSkill {
  typeId: number;
  level: number;
}

export type ProductionMethod = "manufacturing" | "reaction" | "planetary";

/** How one item is made. */
export interface ProductionRecipe {
  method: ProductionMethod;
  /** The blueprint or reaction formula; null for a planetary schematic. */
  blueprintTypeId: number | null;
  /** Seconds per run. */
  time: number;
  /** How many one run makes. */
  quantity: number;
  inputs: ItemAmount[];
  skills: RequiredSkill[];
}

export type BlueprintActivityKind =
  | "manufacturing"
  | "reaction"
  | "invention"
  | "copying"
  | "research_material"
  | "research_time";

/** One thing that can be done with a blueprint, a reaction formula or a relic. */
export interface BlueprintActivity {
  kind: BlueprintActivityKind;
  /** Seconds per run. */
  time: number;
  materials: ItemAmount[];
  products: (ItemAmount & {
    /** Base chance of success; null when it cannot fail. */
    probability: number | null;
  })[];
  skills: RequiredSkill[];
}

/** One way to invent a blueprint. */
export interface Invention {
  /** The blueprint or relic it is invented from. */
  sourceTypeId: number;
  /** Runs on the blueprint copy a success gives. */
  runs: number;
  probability: number | null;
  time: number;
  materials: ItemAmount[];
  skills: RequiredSkill[];
}

/** An ore, ice or intermediate that reprocesses into the item. */
export interface ReprocessingSource {
  typeId: number;
  groupName: string;
  /** What one batch yields, before losses. */
  quantity: number;
  /** Units in a batch. */
  portionSize: number;
  /** m³ of one unit; null when unknown. */
  volume: number | null;
}

/** Every way the game data says an item comes about. */
export interface TypeProduction {
  /**
   * The recipe of the item and of everything in its production chain that has
   * one, keyed by what it makes. Empty for an item nothing makes.
   */
  recipes: Record<number, ProductionRecipe>;
  /** What the item itself can do, when it is a blueprint, formula or relic. */
  activities: BlueprintActivity[];
  /** How the item, when a blueprint, or else its own blueprint is invented. */
  inventions: Invention[];
  reprocessedFrom: ReprocessingSource[];
  /** What it is the compressed form of. */
  compressedFrom: number[];
  /** For a mutated item: what is mutated, and with what. */
  mutation: { sources: number[]; mutaplasmids: number[] } | null;
  /** The planet types a raw planetary resource is extracted on. */
  planets: { typeId: number; name: string }[];
  /** The name of every item above, keyed by type id. */
  names: Record<number, string>;
}

export const emptyTypeProduction: TypeProduction = {
  recipes: {},
  activities: [],
  inventions: [],
  reprocessedFrom: [],
  compressedFrom: [],
  mutation: null,
  planets: [],
  names: {},
};

/** Whether there is anything to show on the Production tab. */
export const hasProduction = (production: TypeProduction): boolean =>
  Object.keys(production.recipes).length > 0 ||
  production.activities.length > 0 ||
  production.inventions.length > 0 ||
  production.reprocessedFrom.length > 0 ||
  production.compressedFrom.length > 0 ||
  production.mutation !== null ||
  production.planets.length > 0;

export const METHOD_LABELS: Record<ProductionMethod, string> = {
  manufacturing: "Manufacturing",
  reaction: "Reaction",
  planetary: "Planetary industry",
};

/** One item of a production chain. */
export interface ChainNode extends DiagramNode {
  sources: number[];
  targets: number[];
  /** Null for a raw material: the chain starts there. */
  recipe: ProductionRecipe | null;
  /** 0 for the finished item; otherwise the most steps from it to there. */
  stepsLeft: number;
}

/**
 * Everything that goes into an item, as a graph. Keyed by type id, the item
 * itself first; empty when nothing makes it.
 */
export function buildProductionChain(
  typeId: number,
  { recipes, names }: Pick<TypeProduction, "recipes" | "names">,
): Map<number, ChainNode> {
  const chain = new Map<number, ChainNode>();
  if (!recipes[typeId]) return chain;

  const add = (id: number): ChainNode => {
    const known = chain.get(id);
    if (known) return known;
    const recipe = recipes[id] ?? null;
    const node: ChainNode = {
      typeId: id,
      name: names[id] ?? `#${id}`,
      recipe,
      sources: recipe?.inputs.map((input) => input.typeId) ?? [],
      targets: [],
      stepsLeft: 0,
    };
    chain.set(id, node);
    for (const source of node.sources) add(source).targets.push(id);
    return node;
  };
  add(typeId);

  // Every item sits one step before the first thing that needs it. An item is
  // marked before its uses are followed, so a loop cannot go round for ever:
  // some old starbase structures, such as the Silo, are made from themselves.
  const placed = new Set([typeId]);
  const place = (node: ChainNode): number => {
    if (placed.has(node.typeId)) return node.stepsLeft;
    placed.add(node.typeId);
    for (const id of node.targets) {
      const target = chain.get(id);
      if (target) node.stepsLeft = Math.max(node.stepsLeft, place(target) + 1);
    }
    return node.stepsLeft;
  };
  for (const node of chain.values()) place(node);
  return chain;
}

/** One item's place in the chain, in words. */
export function describeChainNode(
  node: ChainNode,
  chain: ReadonlyMap<number, ChainNode>,
): string {
  const nameOf = (id: number) => chain.get(id)?.name ?? `#${id}`;
  const { recipe } = node;
  const made = recipe
    ? `${recipe.quantity} made from ${formatList(
        recipe.inputs.map(
          (input) => `${input.quantity} ${nameOf(input.typeId)}`,
        ),
      )} in ${formatCycleTime(recipe.time)}.`
    : "Raw material.";
  return node.targets.length > 0
    ? `${made} Used in ${formatList(node.targets.map(nameOf))}.`
    : made;
}
