import type { PiCatalog, PiSchematic } from "./catalog";
import { schematicsByInput, schematicsByOutput } from "./catalog";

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

export interface PiTrace {
  /** Everything it is made from, down to the planets. */
  upstream: ReadonlySet<number>;
  /** Everything it ends up in. */
  downstream: ReadonlySet<number>;
}

/** Follow one item's production chain both ways. */
export function tracePiGraph(graph: PiGraph, typeId: number): PiTrace {
  const follow = (direction: "sources" | "targets") => {
    const reached = new Set<number>();
    const queue = [typeId];
    for (const id of queue) {
      for (const next of graph.get(id)?.[direction] ?? []) {
        if (reached.has(next)) continue;
        reached.add(next);
        queue.push(next);
      }
    }
    return reached;
  };
  return { upstream: follow("sources"), downstream: follow("targets") };
}

/** "1 h", "30 min", "2 h 30 min". */
export function formatCycleTime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.round((seconds % 3600) / 60);
  if (hours > 0 && minutes > 0) return `${hours} h ${minutes} min`;
  if (hours > 0) return `${hours} h`;
  if (minutes > 0) return `${minutes} min`;
  return `${seconds} s`;
}

const LIST_FORMAT = new Intl.ListFormat("en-US", { type: "conjunction" });

/** One item's place in the chain, in words. */
export function describeNode(node: PiGraphNode, graph: PiGraph): string {
  const names = (typeIds: readonly number[]) =>
    LIST_FORMAT.format(typeIds.map((id) => graph.get(id)?.name ?? `#${id}`));
  const { schematic } = node;
  const sentences: string[] = [];
  if (schematic) {
    const inputs = LIST_FORMAT.format(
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
