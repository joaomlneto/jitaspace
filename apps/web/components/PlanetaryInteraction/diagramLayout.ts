import type { PiGraph, PiGraphNode } from "./schematics";

/** Vertical space one box takes, gap included. */
export const ROW_HEIGHT = 34;
/** Vertical space a line passing through a column takes. */
const LANE_HEIGHT = 12;
const SWEEPS = 12;

export interface DiagramColumn {
  /** Null for the planets. */
  tier: number | null;
  nodes: { node: PiGraphNode; y: number }[];
}

export interface DiagramEdge {
  from: number;
  to: number;
  /**
   * Where the line is in each column it touches, first to last. One that
   * skips a tier has a point of its own in the columns between, so it runs
   * past their boxes rather than behind one.
   */
  points: { column: number; y: number }[];
}

export interface DiagramLayout {
  columns: DiagramColumn[];
  edges: DiagramEdge[];
  height: number;
}

/** A box, or the lane of a line passing through. */
interface Slot {
  node: PiGraphNode | null;
  y: number;
}

/** One line's step from a column to the next. */
interface Segment {
  left: Slot;
  right: Slot;
}

const positionsOf = (column: readonly Slot[]) =>
  new Map(column.map((slot, index) => [slot, index]));

/** How many pairs of lines cross between two neighbouring columns. */
function crossings(
  left: readonly Slot[],
  right: readonly Slot[],
  segments: readonly Segment[],
): number {
  const leftAt = positionsOf(left);
  const rightAt = positionsOf(right);
  const ends = segments.map((segment): [number, number] => [
    leftAt.get(segment.left) ?? 0,
    rightAt.get(segment.right) ?? 0,
  ]);
  let count = 0;
  ends.forEach(([l1, r1], index) => {
    for (const [l2, r2] of ends.slice(index + 1)) {
      if ((l1 - l2) * (r1 - r2) < 0) count++;
    }
  });
  return count;
}

/** Sort `column` by the average position of what each slot connects to. */
function sortByNeighbours(
  column: readonly Slot[],
  neighbours: readonly Slot[],
  segments: readonly Segment[],
  side: "left" | "right",
): Slot[] {
  const other = side === "left" ? "right" : "left";
  const neighbourAt = positionsOf(neighbours);
  const ownAt = positionsOf(column);
  const average = (slot: Slot) => {
    const at = segments
      .filter((segment) => segment[side] === slot)
      .map((segment) => neighbourAt.get(segment[other]) ?? 0);
    return at.length === 0
      ? (ownAt.get(slot) ?? 0)
      : at.reduce((sum, position) => sum + position, 0) / at.length;
  };
  const keys = new Map(column.map((slot) => [slot, average(slot)]));
  return [...column].sort((a, b) => (keys.get(a) ?? 0) - (keys.get(b) ?? 0));
}

/**
 * Order every column so that few lines cross: sweep back and forth, sorting
 * each column by its neighbours' positions, and keep the best order seen.
 */
function orderColumns(start: Slot[][], segments: readonly Segment[][]) {
  const total = (columns: readonly Slot[][]) =>
    segments.reduce(
      (sum, between, index) =>
        sum +
        crossings(columns[index] ?? [], columns[index + 1] ?? [], between),
      0,
    );
  let columns = start;
  let best = { columns, crossings: total(columns) };
  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    const forward = sweep % 2 === 0;
    const next = [...columns];
    for (let step = 1; step < next.length; step++) {
      const index = forward ? step : next.length - 1 - step;
      const neighbour = forward ? index - 1 : index + 1;
      next[index] = sortByNeighbours(
        next[index] ?? [],
        next[neighbour] ?? [],
        segments[Math.min(index, neighbour)] ?? [],
        forward ? "right" : "left",
      );
    }
    columns = next;
    const count = total(columns);
    if (count < best.crossings) best = { columns, crossings: count };
  }
  return best.columns;
}

/**
 * Lay the production graph out in columns: planets, then P0 to P4.
 *
 * Works in rows and column numbers only, never measured sizes, so the server
 * and the browser draw the same thing and the diagram is in the static HTML.
 */
export function layoutPiGraph(graph: PiGraph): DiagramLayout {
  const nodes = [...graph.values()].sort((a, b) =>
    a.name.localeCompare(b.name, "en"),
  );
  const tiers = [...new Set(nodes.map((node) => node.tier))].sort(
    (a, b) => (a ?? -1) - (b ?? -1),
  );
  const slotOf = new Map<number, Slot>(
    nodes.map((node) => [node.typeId, { node, y: 0 }]),
  );
  const slots = tiers.map((tier) =>
    [...slotOf.values()].filter((slot) => slot.node?.tier === tier),
  );
  const segments: Segment[][] = tiers.slice(1).map(() => []);

  const lines = nodes.flatMap((node) =>
    node.targets.flatMap((targetId) => {
      const target = slotOf.get(targetId);
      const source = slotOf.get(node.typeId);
      if (!source || !target?.node) return [];
      const first = tiers.indexOf(node.tier);
      const last = tiers.indexOf(target.node.tier);
      if (last <= first) return [];
      const path = [source];
      for (let column = first + 1; column < last; column++) {
        const lane: Slot = { node: null, y: 0 };
        slots[column]?.push(lane);
        path.push(lane);
      }
      path.push(target);
      path.slice(1).forEach((right, index) => {
        const left = path[index];
        if (left) segments[first + index]?.push({ left, right });
      });
      return [{ from: node.typeId, to: targetId, first, path }];
    }),
  );

  const heightOf = (slot: Slot) => (slot.node ? ROW_HEIGHT : LANE_HEIGHT);
  const filled = (column: readonly Slot[]) =>
    column.reduce((sum, slot) => sum + heightOf(slot), 0);
  const ordered = orderColumns(slots, segments);
  const height = Math.max(0, ...ordered.map(filled));
  for (const column of ordered) {
    // Shorter columns are spread over the full height.
    const gap =
      column.length > 0 ? (height - filled(column)) / column.length : 0;
    let top = 0;
    for (const slot of column) {
      const space = heightOf(slot) + gap;
      slot.y = top + space / 2;
      top += space;
    }
  }

  return {
    height,
    columns: tiers.map((tier, index) => ({
      tier,
      nodes: (ordered[index] ?? []).flatMap(({ node, y }) =>
        node ? [{ node, y }] : [],
      ),
    })),
    edges: lines.map(({ from, to, first, path }) => ({
      from,
      to,
      points: path.map((slot, index) => ({ column: first + index, y: slot.y })),
    })),
  };
}
