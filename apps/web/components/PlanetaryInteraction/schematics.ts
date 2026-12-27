import type { PiCatalog, PiSchematic } from "./catalog";
import type { DiagramLayout } from "~/components/ProductionDiagram";
import {
  formatCycleTime,
  formatList,
  layoutDiagram,
} from "~/components/ProductionDiagram";
import {
  schematicsByInput,
  schematicsByOutput,
  TIER_NAMES,
  tierLabel,
} from "./catalog";

/** A planet type or a commodity: one box in the production diagram. */
export interface PiGraphNode {
  typeId: number;
  name: string;
  /** Null for a planet type. */
  tier: number | null;
  /** The schematic that makes it; null for planets and raw resources. */
  schematic: PiSchematic | null;
  /** What it directly comes from: its recipe's inputs, or the planets with it. */
  sources: number[];
  /** What it directly goes into. */
  targets: number[];
}

/** Every planet type and commodity, keyed by type id. */
export type PiGraph = ReadonlyMap<number, PiGraphNode>;

/** Join the planets, their resources and the schematics into one graph. */
export function buildPiGraph(catalog: PiCatalog): PiGraph {
  const byOutput = schematicsByOutput(catalog.schematics);
  const byInput = schematicsByInput(catalog.schematics);
  const graph = new Map<number, PiGraphNode>();

  for (const type of Object.values(catalog.types)) {
    if (type.tier === null) continue;
    const schematic = byOutput.get(type.typeId) ?? null;
    graph.set(type.typeId, {
      typeId: type.typeId,
      name: type.name,
      tier: type.tier,
      schematic,
      sources: schematic?.inputs.map((input) => input.typeId) ?? [],
      targets: (byInput.get(type.typeId) ?? []).flatMap((consumer) =>
        consumer.output ? [consumer.output.typeId] : [],
      ),
    });
  }
  for (const planet of catalog.planets) {
    const resources = planet.resourceTypeIds.filter((id) => graph.has(id));
    graph.set(planet.typeId, {
      typeId: planet.typeId,
      name: planet.name,
      tier: null,
      schematic: null,
      sources: [],
      targets: resources,
    });
    for (const id of resources) graph.get(id)?.sources.push(planet.typeId);
  }
  return graph;
}

/** Where each column of the diagram sits, by tier; the planets' key is "planets". */
const COLUMNS: Record<string, { x: number; width: number }> = {
  planets: { x: 0, width: 100 },
  0: { x: 158, width: 150 },
  1: { x: 364, width: 150 },
  2: { x: 570, width: 202 },
  3: { x: 842, width: 180 },
  4: { x: 1076, width: 204 },
};

/** Lay the production graph out in columns: planets, then P0 to P4. */
export function layoutPiGraph(graph: PiGraph): DiagramLayout<PiGraphNode> {
  const nodes = [...graph.values()];
  const tiers = [...new Set(nodes.map((node) => node.tier))].sort(
    (a, b) => (a ?? -1) - (b ?? -1),
  );
  return layoutDiagram(
    tiers.map((tier) => {
      const id = String(tier ?? "planets");
      return {
        column: {
          id,
          title: tier === null ? "Planets" : tierLabel(tier),
          subtitle: tier === null ? "Where to extract" : TIER_NAMES[tier],
          ...(COLUMNS[id] ?? { x: 0, width: 0 }),
        },
        nodes: nodes.filter((node) => node.tier === tier),
      };
    }),
  );
}

/** One item's place in the chain, in words. */
export function describeNode(node: PiGraphNode, graph: PiGraph): string {
  const names = (typeIds: readonly number[]) =>
    formatList(typeIds.map((id) => graph.get(id)?.name ?? `#${id}`));
  const { schematic } = node;
  const sentences: string[] = [];
  if (schematic) {
    const inputs = formatList(
      schematic.inputs.map(
        ({ typeId, quantity }) => `${quantity} ${names([typeId])}`,
      ),
    );
    sentences.push(
      `${schematic.output?.quantity ?? 0} made from ${inputs} every ${formatCycleTime(schematic.cycleTime)}.`,
    );
  } else if (node.sources.length > 0) {
    sentences.push(`Found on ${names(node.sources)} planets.`);
  }
  if (node.targets.length > 0) {
    sentences.push(
      `${node.tier === null ? "Has" : "Used in"} ${names(node.targets)}.`,
    );
  }
  return sentences.join(" ");
}
