/**
 * @jest-environment node
 */
import { describe, expect, it } from "@jest/globals";

import type { DatabaseRelation } from "~/lib/databaseStatus";
import {
  bundleRelations,
  drawRelations,
  layoutTables,
  TABLE_WIDTH,
  tableHeight,
} from "~/lib/databaseDiagram";

const relation = (
  table: string,
  references: string,
  overrides: Partial<DatabaseRelation> = {},
): DatabaseRelation => ({
  table,
  references,
  columns: [`${references}Id`],
  optional: false,
  unique: false,
  ...overrides,
});

describe("layoutTables", () => {
  // A hub with 30 tables around it, a separate pair, and two loners.
  const spokes = Array.from({ length: 30 }, (_, index) => `Spoke${index}`);
  const names = ["Alone", "Hub", "Left", "Lonely", "Right", ...spokes];
  // Anything from no columns to 34.
  const tables = names.map((name, index) => ({
    name,
    height: tableHeight(index),
  }));
  const relations = [
    ...spokes.map((spoke) => relation(spoke, "Hub")),
    relation("Hub", "Hub"),
    relation("Left", "Right"),
  ];
  const positions = layoutTables(tables, relations);

  it("places every table, without overlaps", () => {
    expect([...positions.keys()].sort()).toEqual([...names].sort());

    const placed = [...positions.values()];
    placed.forEach((a, index) => {
      for (const b of placed.slice(index + 1)) {
        const apart =
          Math.abs(a.x - b.x) >= TABLE_WIDTH ||
          Math.abs(a.y - b.y) >= (a.height + b.height) / 2;
        expect(apart).toBe(true);
      }
    });
  });

  it("sets unrelated tables out below the largest group", () => {
    const bottomOfHub = Math.max(
      ...["Hub", ...spokes].map((name) => positions.get(name)?.y ?? Infinity),
    );
    for (const name of ["Left", "Right", "Alone", "Lonely"]) {
      expect(positions.get(name)?.y).toBeGreaterThan(bottomOfHub);
    }
  });

  it("draws the same schema the same way every time", () => {
    expect(layoutTables(tables, relations)).toEqual(positions);
  });

  it("copes with a database that has no tables", () => {
    expect(layoutTables([], []).size).toBe(0);
  });
});

describe("bundleRelations", () => {
  it("joins foreign keys that would draw the same line", () => {
    const bundles = bundleRelations([
      relation("Effect", "Attribute", { columns: ["rangeId"] }),
      relation("Effect", "Attribute", { columns: ["durationId", "unitId"] }),
      relation("Effect", "Attribute", { columns: ["maybeId"], optional: true }),
      relation("Attribute", "Effect", { columns: ["effectId"] }),
    ]);
    expect(bundles.map(({ table, keys }) => [table, keys])).toEqual([
      ["Effect", ["rangeId", "durationId, unitId"]],
      ["Effect", ["maybeId"]],
      ["Attribute", ["effectId"]],
    ]);
  });
});

describe("drawRelations", () => {
  const positions = new Map([
    ["Child", { x: 0, y: 0, height: 60 }],
    ["Parent", { x: 500, y: 0, height: 200 }],
  ]);
  const draw = (...relations: DatabaseRelation[]) =>
    drawRelations(bundleRelations(relations), positions);
  const count = (path: string | undefined, command: string) =>
    path?.split(command).length;

  it("runs from border to border, labelled halfway", () => {
    const [line] = draw(relation("Child", "Parent"));
    expect(line?.path).toMatch(/^M130\.0,0\.0L370\.0,0\.0M/);
    expect(line?.label).toEqual({ x: 250, y: 0 });
  });

  it("marks each end with how many rows it can have", () => {
    const [many] = draw(relation("Child", "Parent"));
    const [one] = draw(relation("Child", "Parent", { unique: true }));
    const [optional] = draw(relation("Child", "Parent", { optional: true }));
    // The crow's foot is the only mark with a second line segment.
    expect(count(many?.path, "L")).toBe((count(one?.path, "L") ?? 0) + 1);
    // A nullable key adds a circle (two arcs) at the parent's end.
    expect(count(optional?.path, "A")).toBe((count(many?.path, "A") ?? 0) + 2);
  });

  it("keeps lines between the same two tables apart, whichever way they point", () => {
    const lines = draw(
      relation("Child", "Parent"),
      relation("Child", "Parent", { optional: true }),
      relation("Parent", "Child"),
    );
    expect(lines.map((line) => Math.round(line.label.y)).sort()).toEqual(
      [-16, 0, 16].sort(),
    );
    // Their labels are spread out too, rather than stacked at the middle.
    expect(new Set(lines.map((line) => Math.round(line.label.x))).size).toBe(3);
  });

  it("loops a table's reference to itself outside the table", () => {
    const [line] = draw(relation("Child", "Child"));
    expect(line?.label.x).toBeGreaterThan(TABLE_WIDTH / 2);
    expect(line?.label.y).toBeLessThan(-30);
  });

  it("refuses a relation to a table it has no position for", () => {
    expect(() => draw(relation("Child", "Missing"))).toThrow(/Missing/);
  });
});
