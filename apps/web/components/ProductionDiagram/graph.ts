/** One box of a production diagram. */
export interface DiagramNode {
  typeId: number;
  name: string;
  /** What it directly comes from. */
  sources: readonly number[];
  /** What it directly goes into. */
  targets: readonly number[];
}

export type DiagramGraph<N extends DiagramNode = DiagramNode> = ReadonlyMap<
  number,
  N
>;

export interface DiagramTrace {
  /** Everything it is made from, all the way down. */
  upstream: ReadonlySet<number>;
  /** Everything it ends up in. */
  downstream: ReadonlySet<number>;
}

/** Follow one item's production chain both ways. */
export function traceGraph(graph: DiagramGraph, typeId: number): DiagramTrace {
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

/** "20 s", "2 min 30 s", "2 h 30 min", "5 d 13 h 20 min". */
export function formatCycleTime(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  return [
    [Math.floor(minutes / 1440), "d"],
    [Math.floor(minutes / 60) % 24, "h"],
    [minutes % 60, "min"],
    [seconds % 60, "s"],
  ]
    .filter(([amount]) => amount !== 0)
    .map(([amount, unit]) => `${amount} ${unit}`)
    .join(" ");
}

const LIST_FORMAT = new Intl.ListFormat("en-US", { type: "conjunction" });

/** "Water", "Water and Oxygen", "Water, Oxygen, and Coolant". */
export const formatList = (items: readonly string[]) =>
  LIST_FORMAT.format(items);
