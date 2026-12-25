"use client";

import type { Edge, EdgeProps, Node, NodeProps } from "@xyflow/react";
import { useMemo, useState } from "react";
import { Select, Stack, Text, useComputedColorScheme } from "@mantine/core";
import {
  BaseEdge,
  Controls,
  Handle,
  MiniMap,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useKeyPress,
  useReactFlow,
} from "@xyflow/react";
import clsx from "clsx";

import type { RelationLine } from "~/lib/databaseDiagram";
import type { DatabaseRelation, DatabaseTableStat } from "~/lib/databaseStatus";
import {
  bundleRelations,
  drawRelations,
  layoutTables,
  TABLE_HEIGHT,
  TABLE_WIDTH,
} from "~/lib/databaseDiagram";
import classes from "./DatabaseDiagram.module.css";

import "@xyflow/react/dist/style.css";

/** How something stands out while a table is selected; unset when none is. */
type Emphasis = "selected" | "related" | "dimmed" | undefined;

type TableNode = Node<
  { table: DatabaseTableStat; emphasis: Emphasis },
  "table"
>;
type RelationEdge = Edge<
  { line: RelationLine; keys: string[]; emphasis: Emphasis },
  "relation"
>;

function TableNodeCard({ data: { table, emphasis } }: NodeProps<TableNode>) {
  return (
    <div className={classes.table} data-emphasis={emphasis} title={table.name}>
      <Text size="sm" fw={600} truncate>
        {table.label}
      </Text>
      <Text size="xs" c="dimmed">
        {table.rowCount.toLocaleString()} records
      </Text>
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
  const { line, keys, emphasis } = data;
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
      data-emphasis={emphasis}
      // Naming all of them at once would bury the diagram.
      label={emphasis === "related" ? label : undefined}
      labelX={line.label.x}
      labelY={line.label.y}
      labelStyle={{ fill: "var(--mantine-color-text)" }}
      labelBgStyle={{ fill: "var(--mantine-color-body)" }}
    />
  );
}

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

  // Sorted by name, because `tables` is ordered by row count: the diagram must
  // not rearrange itself when a refresh finds two tables have swapped places.
  const positions = useMemo(
    () =>
      layoutTables(
        tables.map((table) => table.name).sort((a, b) => a.localeCompare(b)),
        relations,
      ),
    [tables, relations],
  );
  const { bundles, lines } = useMemo(() => {
    const bundles = bundleRelations(relations);
    return { bundles, lines: drawRelations(bundles, positions) };
  }, [relations, positions]);

  /** The table itself and every table it shares a foreign key with. */
  const withRelated = (name: string) =>
    new Set([
      name,
      ...relations
        .filter(
          ({ table, references }) => table === name || references === name,
        )
        .flatMap(({ table, references }) => [table, references]),
    ]);

  const highlighted = selected === null ? null : withRelated(selected);

  const tableEmphasis = (name: string): Emphasis => {
    if (!highlighted) return undefined;
    if (name === selected) return "selected";
    return highlighted.has(name) ? "related" : "dimmed";
  };

  const nodes: TableNode[] = tables.map((table) => ({
    id: table.name,
    type: "table",
    position: positions.get(table.name) ?? { x: 0, y: 0 },
    width: TABLE_WIDTH,
    height: TABLE_HEIGHT,
    data: { table, emphasis: tableEmphasis(table.name) },
  }));

  const edges: RelationEdge[] = bundles.flatMap((bundle, index) => {
    const line = lines[index];
    if (!line) return [];
    const { table, references, optional, unique, keys } = bundle;
    const isRelated = table === selected || references === selected;
    const emphasis = isRelated ? "related" : "dimmed";
    return {
      id: [table, references, optional, unique].join(),
      type: "relation",
      source: table,
      target: references,
      zIndex: isRelated ? 1 : 0,
      data: {
        line,
        keys,
        emphasis: selected === null ? undefined : emphasis,
      },
    };
  });

  const findTable = (name: string | null) => {
    setSelected(name);
    void fitView({
      nodes:
        name === null
          ? undefined
          : [...withRelated(name)].map((id) => ({ id })),
      maxZoom: 1,
      duration: 400,
    });
  };

  return (
    // React Flow takes its colours from a `light` or `dark` class around it.
    <div className={clsx(classes.canvas, colorScheme)}>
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
          setSelected((current) => (current === node.id ? null : node.id))
        }
        onPaneClick={() => setSelected(null)}
      >
        <Panel position="top-left">
          <Select
            aria-label="Find a table"
            placeholder="Find a table"
            size="xs"
            w={240}
            searchable
            clearable
            data={tables
              .map((table) => ({ value: table.name, label: table.label }))
              .sort((a, b) => a.label.localeCompare(b.label))}
            value={selected}
            onChange={findTable}
          />
        </Panel>
        <Controls showInteractive={false} />
        <MiniMap pannable zoomable className={classes.minimap} />
      </ReactFlow>
    </div>
  );
}

/** Entity-relation diagram of the database, with each table's record count. */
export function DatabaseDiagram(props: Readonly<DatabaseDiagramProps>) {
  return (
    <Stack gap="xs">
      <Text size="xs" c="dimmed">
        Lines are foreign keys, with a crow&apos;s foot at the end that can have
        many records. Click a table to highlight its relations. Drag to move
        around; hold Ctrl or ⌘ and scroll to zoom.
      </Text>
      <ReactFlowProvider>
        <DatabaseDiagramCanvas {...props} />
      </ReactFlowProvider>
    </Stack>
  );
}
