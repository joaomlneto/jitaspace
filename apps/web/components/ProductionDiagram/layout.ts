import type { DiagramNode } from "./graph";

/** Vertical space one box takes, gap included. */
export const ROW_HEIGHT = 34;
/** Vertical space a line passing through a column takes. */
const LANE_HEIGHT = 12;
const SWEEPS = 12;

/** A column's place in the drawing and its title. */
export interface DiagramColumn {
  id: string;
  title: string;
  subtitle?: string;
  x: number;
  width: number;
}

/** A column with its boxes, each at the height of its middle. */
export type PlacedColumn<N, C> = C & { nodes: { node: N; y: number }[] };

export interface DiagramEdge {
  from: number;
  to: number;
  /**
   * Where the line is in each column it touches, first to last. One that
   * skips a column has a point of its own in the ones between, so it runs
   * past their boxes rather than behind one.
   */
  points: { column: number; y: number }[];
}

export interface DiagramLayout<
  N extends DiagramNode = DiagramNode,
  C extends DiagramColumn = DiagramColumn,
> {
  columns: PlacedColumn<N, C>[];
  edges: DiagramEdge[];
  height: number;
}

/** A box, or the lane of the lines from one box passing through. */
interface Slot {
  node: DiagramNode | null;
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
 * Lay a production graph out in the given columns, each item's box in the one
 * that lists it, so that few lines cross.
 *
 * Works in rows and column numbers only, never measured sizes, so the server
 * and the browser draw the same thing and the diagram can be in the HTML.
 */
export function layoutDiagram<N extends DiagramNode, C extends DiagramColumn>(
  columns: readonly { column: C; nodes: readonly N[] }[],
): DiagramLayout<N, C> {
  const placed = new Map<number, { slot: Slot; node: N; column: number }>();
  const slots = columns.map(({ nodes }, column) =>
    [...nodes]
      .sort((a, b) => a.name.localeCompare(b.name, "en"))
      .map((node) => {
        const slot: Slot = { node, y: 0 };
        placed.set(node.typeId, { slot, node, column });
        return slot;
      }),
  );
  const segments: Segment[][] = columns.slice(1).map(() => []);

  const lines = [...placed.values()].flatMap((source) => {
    // Every line from one box shares its way past the columns in between:
    // Tritanium goes into dozens of items, and a lane each would be a wall.
    const trunk = [source.slot];
    return source.node.targets.flatMap((targetId) => {
      const target = placed.get(targetId);
      if (!target || target.column <= source.column) return [];
      while (trunk.length < target.column - source.column) {
        const lane: Slot = { node: null, y: 0 };
        const left = trunk[trunk.length - 1];
        const column = source.column + trunk.length;
        slots[column]?.push(lane);
        if (left) segments[column - 1]?.push({ left, right: lane });
        trunk.push(lane);
      }
      const path = [
        ...trunk.slice(0, target.column - source.column),
        target.slot,
      ];
      const last = path[path.length - 2];
      if (last) {
        segments[target.column - 1]?.push({ left: last, right: target.slot });
      }
      return [
        { from: source.node.typeId, to: targetId, first: source.column, path },
      ];
    });
  });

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
    columns: columns.map(({ column }, index) => ({
      ...column,
      nodes: (ordered[index] ?? []).flatMap((slot) => {
        const node = slot.node && placed.get(slot.node.typeId)?.node;
        return node ? [{ node, y: slot.y }] : [];
      }),
    })),
    edges: lines.map(({ from, to, first, path }) => ({
      from,
      to,
      points: path.map((slot, index) => ({ column: first + index, y: slot.y })),
    })),
  };
}
