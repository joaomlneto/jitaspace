"use client";

import type { Edge, EdgeProps, Node, NodeProps } from "@xyflow/react";
import type { CSSProperties } from "react";
import { useMemo, useState } from "react";
import {
  Button,
  Group,
  Select,
  Stack,
  Text,
  useComputedColorScheme,
} from "@mantine/core";
import { IconKey, IconLink } from "@tabler/icons-react";
import {
  BaseEdge,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useKeyPress,
  useReactFlow,
} from "@xyflow/react";
import clsx from "clsx";

import type { RelationLine } from "~/lib/databaseDiagram";
import type {
  DatabaseColumn,
  DatabaseRelation,
  DatabaseTableStat,
} from "~/lib/databaseStatus";
import {
  bundleRelations,
  COLUMN_HEIGHT,
  drawRelations,
  HEADER_HEIGHT,
  layoutTables,
  TABLE_WIDTH,
  tableHeight,
} from "~/lib/databaseDiagram";
import classes from "./DatabaseDiagram.module.css";

import "@xyflow/react/dist/style.css";

type TableNode = Node<
  {
    table: DatabaseTableStat;
    /** The columns that are part of a foreign key. */
    foreignKeys: ReadonlySet<string>;
    isSelected: boolean;
  },
  "table"
>;
type RelationEdge = Edge<
  { line: RelationLine; keys: string[]; isLabelled: boolean },
  "relation"
>;

const describeColumn = (column: DatabaseColumn, isForeignKey: boolean) =>
  [
    `${column.name}: ${column.type}`,
    column.primaryKey && "primary key",
    isForeignKey && "foreign key",
    column.nullable && "can be empty",
  ]
    .filter(Boolean)
    .join(", ");

function TableNodeCard({
  data: { table, foreignKeys, isSelected },
}: NodeProps<TableNode>) {
  return (
    <div
      className={classes.table}
      data-selected={isSelected}
      title={table.name}
    >
      <div className={classes.header}>
        <Text size="sm" fw={600} truncate>
          {table.label}
        </Text>
        <Text size="xs" c="dimmed">
          {table.rowCount.toLocaleString()} records
        </Text>
      </div>
      {table.columns.map((column) => {
        const isForeignKey = foreignKeys.has(column.name);
        return (
          <div
            key={column.name}
            className={classes.column}
            title={describeColumn(column, isForeignKey)}
          >
            <span className={classes.keys}>
              {column.primaryKey && <IconKey size={11} aria-hidden />}
              {isForeignKey && <IconLink size={11} aria-hidden />}
            </span>
            <span className={classes.name}>{column.name}</span>
            <span className={classes.type}>
              {column.type}
              {column.nullable && "?"}
            </span>
          </div>
        );
      })}
      <Handle
        type="source"
        position={Position.Top}
        className={classes.handle}
      />
      <Handle
        type="target"
        position={Position.Top}
        className={classes.handle}
      />
    </div>
  );
}

function RelationLineEdge({ id, data }: EdgeProps<RelationEdge>) {
  if (!data) return null;
  const { line, keys, isLabelled } = data;
  const label = (
    <>
      {keys.length > 2 ? `${keys.length} keys` : keys.join(", ")}
      <title>{keys.join("\n")}</title>
    </>
  );
  return (
    <BaseEdge
      id={id}
      path={line.path}
      className={classes.line}
      // Naming all of them at once would bury the diagram.
      label={isLabelled ? label : undefined}
      labelX={line.label.x}
      labelY={line.label.y}
      labelStyle={{ fill: "var(--mantine-color-text)" }}
      labelBgStyle={{ fill: "var(--mantine-color-body)" }}
    />
  );
}

/** The stylesheet draws tables at the sizes the layout made room for. */
const CANVAS_STYLE = {
  "--header-height": `${HEADER_HEIGHT}px`,
  "--column-height": `${COLUMN_HEIGHT}px`,
} as CSSProperties;

const nodeTypes = { table: TableNodeCard };
const edgeTypes = { relation: RelationLineEdge };

export interface DatabaseDiagramProps {
  tables: DatabaseTableStat[];
  relations: DatabaseRelation[];
}

function DatabaseDiagramCanvas({
  tables,
  relations,
}: Readonly<DatabaseDiagramProps>) {
  const colorScheme = useComputedColorScheme("dark");
  const { fitView } = useReactFlow();
  const isCommandHeld = useKeyPress("Meta");
  const [selected, setSelected] = useState<string | null>(null);

  // Everything, or the selected table with the tables it shares a key with.
  const shown = useMemo(() => {
    if (selected === null) return { tables, relations };
    const own = relations.filter(
      ({ table, references }) => table === selected || references === selected,
    );
    const names = new Set([
      selected,
      ...own.flatMap(({ table, references }) => [table, references]),
    ]);
    return {
      tables: tables.filter((table) => names.has(table.name)),
      relations: own,
    };
  }, [tables, relations, selected]);

  // Sorted by name, because `tables` is ordered by row count: the diagram must
  // not rearrange itself when a refresh finds two tables have swapped places.
  const positions = useMemo(
    () =>
      layoutTables(
        shown.tables
          .map(({ name, columns }) => ({
            name,
            height: tableHeight(columns.length),
          }))
          .sort((a, b) => a.name.localeCompare(b.name)),
        shown.relations,
      ),
    [shown],
  );
  const { bundles, lines } = useMemo(() => {
    const bundles = bundleRelations(shown.relations);
    return { bundles, lines: drawRelations(bundles, positions) };
  }, [shown, positions]);

  const foreignKeys = useMemo(() => {
    const byTable = new Map<string, Set<string>>(
      tables.map((table) => [table.name, new Set()]),
    );
    for (const { table, columns } of relations) {
      for (const column of columns) byTable.get(table)?.add(column);
    }
    return byTable;
  }, [tables, relations]);

  const nodes: TableNode[] = shown.tables.map((table) => ({
    id: table.name,
    type: "table",
    position: positions.get(table.name) ?? { x: 0, y: 0 },
    width: TABLE_WIDTH,
    height: tableHeight(table.columns.length),
    data: {
      table,
      foreignKeys: foreignKeys.get(table.name) ?? new Set(),
      isSelected: table.name === selected,
    },
  }));

  const edges: RelationEdge[] = bundles.flatMap((bundle, index) => {
    const line = lines[index];
    if (!line) return [];
    const { table, references, optional, unique, keys } = bundle;
    return {
      id: [table, references, optional, unique].join(),
      type: "relation",
      source: table,
      target: references,
      data: { line, keys, isLabelled: selected !== null },
    };
  });

  const showTable = (name: string | null) => {
    setSelected(name);
    void fitView({ maxZoom: 1 });
  };

  return (
    <Stack gap="xs">
      {/* Beside the canvas rather than on it, where they would cover tables. */}
      <Group justify="space-between" align="flex-end" wrap="nowrap">
        <Stack gap="xs">
          <Text size="xs" c="dimmed">
            Lines are foreign keys, with a crow&apos;s foot at the end that can
            have many records. Click a table to see only what it is connected
            to. Drag to move around; hold Ctrl or ⌘ and scroll to zoom.
          </Text>
          <Group gap="xs">
            <Select
              aria-label="Find a table"
              placeholder="Find a table"
              size="xs"
              w={240}
              searchable
              data={tables
                .map((table) => ({ value: table.name, label: table.label }))
                .sort((a, b) => a.label.localeCompare(b.label))}
              value={selected}
              onChange={showTable}
            />
            {selected !== null && (
              <Button
                size="xs"
                variant="default"
                onClick={() => showTable(null)}
              >
                Show all tables
              </Button>
            )}
          </Group>
        </Stack>
        <MiniMap
          pannable
          zoomable
          className={classes.minimap}
          style={{ width: 170, height: 90 }}
        />
      </Group>
      {/* React Flow takes its colours from a `light` or `dark` class around it. */}
      <div className={clsx(classes.canvas, colorScheme)} style={CANVAS_STYLE}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          nodeOrigin={[0.5, 0.5]}
          fitView
          minZoom={0.05}
          nodesDraggable={false}
          nodesConnectable={false}
          // 200 tab stops would trap a keyboard user; "Find a table" reaches
          // every table, and the table view lists them all.
          nodesFocusable={false}
          edgesFocusable={false}
          elementsSelectable={false}
          // Leave the wheel to the page. Zooming takes Ctrl/⌘ or a pinch, and of
          // those React Flow ignores ⌘ unless it may also stop the page scrolling.
          zoomOnScroll={false}
          zoomActivationKeyCode="Meta"
          preventScrolling={isCommandHeld}
          onNodeClick={(_event, node) =>
            showTable(node.id === selected ? null : node.id)
          }
        >
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
    </Stack>
  );
}

/** Entity-relation diagram: each table's record count and columns. */
export function DatabaseDiagram(props: Readonly<DatabaseDiagramProps>) {
  return (
    <ReactFlowProvider>
      <DatabaseDiagramCanvas {...props} />
    </ReactFlowProvider>
  );
}
