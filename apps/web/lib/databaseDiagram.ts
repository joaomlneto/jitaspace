import type { SimulationLinkDatum, SimulationNodeDatum } from "d3-force";
import {
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
} from "d3-force";

import type { DatabaseRelation } from "./databaseStatus";

/**
 * Geometry of the status page's entity-relation diagram: where each table goes,
 * and the line drawn for each foreign key. Pure and deterministic (d3-force
 * seeds its own generator), so the same schema always draws the same picture.
 */

export const TABLE_WIDTH = 260;
/** Height of a table's name and record count. */
export const HEADER_HEIGHT = 52;
/** Height of one of the columns listed below them. */
export const COLUMN_HEIGHT = 18;

/** How tall a table is drawn: its header, then its columns. */
export const tableHeight = (columnCount: number): number =>
  // The 8 is the space below the last column.
  HEADER_HEIGHT + (columnCount > 0 ? columnCount * COLUMN_HEIGHT + 8 : 0);

/** Space kept between two tables of the same group: room for a line's marks. */
const TABLE_GAP = 64;
/** Space kept between groups of tables that no foreign key joins. */
const GROUP_GAP = 56;
/** Distance between two lines joining the same two tables. */
const PARALLEL_GAP = 16;

const SIMULATION_TICKS = 400;
const MAX_OVERLAP_PASSES = 1000;

export interface Point {
  x: number;
  y: number;
}

/** Where a table goes: its centre, and how tall it is. */
export interface TableBox extends Point {
  height: number;
}

/** A table to place. */
export interface TableToPlace {
  name: string;
  height: number;
}

interface LayoutNode extends SimulationNodeDatum {
  name: string;
  height: number;
  x: number;
  y: number;
}

/** Split the tables into groups joined by foreign keys, largest first. */
const groupTables = (
  tables: readonly TableToPlace[],
  relations: readonly DatabaseRelation[],
): TableToPlace[][] => {
  const byName = new Map(tables.map((table) => [table.name, table]));
  const neighbours = new Map<string, TableToPlace[]>(
    tables.map((table) => [table.name, []]),
  );
  for (const { table, references } of relations) {
    const child = byName.get(table);
    const parent = byName.get(references);
    if (!child || !parent) continue;
    neighbours.get(table)?.push(parent);
    neighbours.get(references)?.push(child);
  }

  const seen = new Set<TableToPlace>();
  const groups: TableToPlace[][] = [];
  for (const start of tables) {
    if (seen.has(start)) continue;
    seen.add(start);
    // `group` grows while it is walked: a breadth-first search.
    const group = [start];
    for (const table of group) {
      for (const neighbour of neighbours.get(table.name) ?? []) {
        if (seen.has(neighbour)) continue;
        seen.add(neighbour);
        group.push(neighbour);
      }
    }
    groups.push(group);
  }
  return groups.sort((a, b) => b.length - a.length);
};

/**
 * Push two tables apart if they overlap, along whichever axis needs the smaller
 * move. Returns whether they did.
 */
const separatePair = (a: LayoutNode, b: LayoutNode): boolean => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const overlapX = TABLE_WIDTH + TABLE_GAP - Math.abs(dx);
  const overlapY = (a.height + b.height) / 2 + TABLE_GAP - Math.abs(dy);
  // Ignore the rounding error left by the previous pass.
  if (overlapX < 0.01 || overlapY < 0.01) return false;
  if (overlapX < overlapY) {
    const shift = ((dx < 0 ? -1 : 1) * overlapX) / 2;
    a.x -= shift;
    b.x += shift;
  } else {
    const shift = ((dy < 0 ? -1 : 1) * overlapY) / 2;
    a.y -= shift;
    b.y += shift;
  }
  return true;
};

/** Push apart every pair of tables that overlap, until none do. */
const separateTables = (nodes: LayoutNode[]) => {
  for (let pass = 0; pass < MAX_OVERLAP_PASSES; pass++) {
    let moved = false;
    for (const [index, a] of nodes.entries()) {
      for (const b of nodes.slice(index + 1)) {
        if (separatePair(a, b)) moved = true;
      }
    }
    if (!moved) return;
  }
};

/** Lay out one group on its own, with its top-left corner at the origin. */
const layoutGroup = (
  group: readonly TableToPlace[],
  relations: readonly DatabaseRelation[],
) => {
  const members = new Set(group.map((table) => table.name));
  const area = group.reduce(
    (sum, table) => sum + TABLE_WIDTH * table.height,
    0,
  );
  // The forces see points, so spread them by how much room the tables need.
  const spacing = Math.sqrt(area / group.length);
  // d3-force fills in the coordinates when the simulation is created.
  const nodes: LayoutNode[] = group.map((table) => ({
    ...table,
    x: Number.NaN,
    y: Number.NaN,
  }));
  const links: SimulationLinkDatum<LayoutNode>[] = relations
    .filter(
      ({ table, references }) => members.has(table) && table !== references,
    )
    .map(({ table, references }) => ({ source: table, target: references }));

  forceSimulation(nodes)
    .force(
      "link",
      forceLink<LayoutNode, SimulationLinkDatum<LayoutNode>>(links)
        .id((node) => node.name)
        .distance(spacing * 1.4),
    )
    .force("charge", forceManyBody().strength(-22 * spacing))
    // Tables are wide and screens are too, so squash vertically.
    .force("x", forceX().strength(0.05))
    .force("y", forceY().strength(0.11))
    .stop()
    .tick(SIMULATION_TICKS);
  separateTables(nodes);

  const left = Math.min(...nodes.map((node) => node.x)) - TABLE_WIDTH / 2;
  const top = Math.min(...nodes.map((node) => node.y - node.height / 2));
  for (const node of nodes) {
    node.x -= left;
    node.y -= top;
  }
  return {
    nodes,
    width: Math.max(...nodes.map((node) => node.x)) + TABLE_WIDTH / 2,
    height: Math.max(...nodes.map((node) => node.y + node.height / 2)),
  };
};

/**
 * Place every table. Related tables are pulled together; the groups are then
 * set out in rows below the largest one, ending with the tables that have no
 * foreign keys.
 */
export const layoutTables = (
  tables: readonly TableToPlace[],
  relations: readonly DatabaseRelation[],
): Map<string, TableBox> => {
  const groups = groupTables(tables, relations).map((group) =>
    layoutGroup(group, relations),
  );
  const rowWidth = Math.max(0, ...groups.map((group) => group.width));

  const positions = new Map<string, TableBox>();
  let left = 0;
  let top = 0;
  let rowHeight = 0;
  for (const { nodes, width, height } of groups) {
    if (left > 0 && left + width > rowWidth) {
      left = 0;
      top += rowHeight + GROUP_GAP;
      rowHeight = 0;
    }
    for (const { name, x, y, height } of nodes) {
      positions.set(name, { x: x + left, y: y + top, height });
    }
    left += width + GROUP_GAP;
    rowHeight = Math.max(rowHeight, height);
  }
  return positions;
};

// ---------------------------------------------------------------------------
// Lines, in crow's foot notation
// ---------------------------------------------------------------------------

/**
 * What one line of the diagram stands for: every foreign key from one table to
 * another whose ends read the same. `DogmaEffect` alone has nine to
 * `DogmaAttribute`, too many to draw side by side.
 */
export type RelationBundle = Omit<DatabaseRelation, "columns"> & {
  /** The columns of each foreign key, as text. */
  keys: string[];
};

export const bundleRelations = (
  relations: readonly DatabaseRelation[],
): RelationBundle[] => {
  const bundles = new Map<string, RelationBundle>();
  for (const { columns, ...ends } of relations) {
    const id = [ends.table, ends.references, ends.optional, ends.unique].join();
    const bundle = bundles.get(id) ?? { ...ends, keys: [] };
    bundle.keys.push(columns.join(", "));
    bundles.set(id, bundle);
  }
  return [...bundles.values()];
};

/** A line's end: the point on a table's border, and the way out from it. */
interface LineEnd {
  at: Point;
  /** Unit vector pointing away from the table. */
  out: Point;
}

const along = ({ at, out }: LineEnd, distance: number, side = 0): Point => ({
  x: at.x + out.x * distance - out.y * side,
  y: at.y + out.y * distance + out.x * side,
});

const pathPoint = ({ x, y }: Point) => `${x.toFixed(1)},${y.toFixed(1)}`;

const bar = (end: LineEnd, distance: number) =>
  `M${pathPoint(along(end, distance, -7))}L${pathPoint(along(end, distance, 7))}`;

const circle = (end: LineEnd, distance: number) => {
  const near = pathPoint(along(end, distance - 4));
  const far = pathPoint(along(end, distance + 4));
  return `M${near}A4,4 0 1 1 ${far}A4,4 0 1 1 ${near}`;
};

const crowsFoot = (end: LineEnd) =>
  `M${pathPoint(along(end, 0, -7))}L${pathPoint(along(end, 12))}L${pathPoint(along(end, 0, 7))}`;

/** The marks at both ends of a foreign key's line. */
const cardinalityMarks = (
  child: LineEnd,
  parent: LineEnd,
  { optional, unique }: RelationBundle,
) =>
  [
    // Any number of child rows, down to none, may point at a parent.
    unique ? bar(child, 8) : crowsFoot(child),
    circle(child, 17),
    bar(parent, 8),
    optional ? circle(parent, 17) : bar(parent, 13),
  ].join("");

/** Where a line starting inside a table, `offset` from its centre, leaves it. */
const borderExit = (centre: TableBox, offset: Point, out: Point): LineEnd => {
  const distance = Math.min(
    out.x === 0
      ? Infinity
      : (TABLE_WIDTH / 2 - Math.sign(out.x) * offset.x) / Math.abs(out.x),
    out.y === 0
      ? Infinity
      : (centre.height / 2 - Math.sign(out.y) * offset.y) / Math.abs(out.y),
  );
  return {
    at: {
      x: centre.x + offset.x + out.x * distance,
      y: centre.y + offset.y + out.y * distance,
    },
    out,
  };
};

export interface RelationLine {
  /** SVG path data: the line and the marks at its ends. */
  path: string;
  /** Where the line's label goes. */
  label: Point;
}

/** The line for a table that points at itself: around its top-right corner. */
const selfLine = (centre: TableBox, relation: RelationBundle): RelationLine => {
  const child: LineEnd = {
    at: {
      x: centre.x + TABLE_WIDTH / 2,
      y: centre.y - centre.height / 2 + HEADER_HEIGHT / 2,
    },
    out: { x: 1, y: 0 },
  };
  const parent: LineEnd = {
    at: { x: centre.x + TABLE_WIDTH / 2 - 30, y: centre.y - centre.height / 2 },
    out: { x: 0, y: -1 },
  };
  const corner = {
    x: along(child, 26).x,
    y: along(parent, 26).y,
  };
  return {
    path:
      `M${pathPoint(child.at)}H${corner.x.toFixed(1)}` +
      `V${corner.y.toFixed(1)}H${parent.at.x.toFixed(1)}V${parent.at.y.toFixed(1)}` +
      cardinalityMarks(child, parent, relation),
    label: corner,
  };
};

/** The line for each bundle, in the order given. */
export const drawRelations = (
  relations: readonly RelationBundle[],
  positions: ReadonlyMap<string, TableBox>,
): RelationLine[] => {
  // Lines joining the same two tables, either way round, run side by side.
  const pairKey = ({ table, references }: RelationBundle) =>
    [table, references].sort((a, b) => a.localeCompare(b)).join(" ");
  const pairSizes = new Map<string, number>();
  for (const relation of relations) {
    const key = pairKey(relation);
    pairSizes.set(key, (pairSizes.get(key) ?? 0) + 1);
  }
  const drawn = new Map<string, number>();

  return relations.map((relation) => {
    const from = positions.get(relation.table);
    const to = positions.get(relation.references);
    if (!from || !to) {
      throw new Error(
        `No position for ${relation.table} or ${relation.references}`,
      );
    }
    if (relation.table === relation.references) return selfLine(from, relation);

    const key = pairKey(relation);
    const pairSize = pairSizes.get(key) ?? 1;
    const index = drawn.get(key) ?? 0;
    drawn.set(key, index + 1);

    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const out = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
    // The same way along the pair for all its lines, whichever way each points.
    const isForward = relation.table < relation.references;
    const side =
      (index - (pairSize - 1) / 2) * PARALLEL_GAP * (isForward ? 1 : -1);
    const offset = { x: -out.y * side, y: out.x * side };

    const child = borderExit(from, offset, out);
    const parent = borderExit(to, offset, { x: -out.x, y: -out.y });
    // Halfway along a lone line; spread out when several run together, so that
    // one label does not cover the next.
    const share = (index + 1) / (pairSize + 1);
    const labelAt = isForward ? share : 1 - share;
    return {
      path:
        `M${pathPoint(child.at)}L${pathPoint(parent.at)}` +
        cardinalityMarks(child, parent, relation),
      label: {
        x: child.at.x + (parent.at.x - child.at.x) * labelAt,
        y: child.at.y + (parent.at.y - child.at.y) * labelAt,
      },
    };
  });
};
