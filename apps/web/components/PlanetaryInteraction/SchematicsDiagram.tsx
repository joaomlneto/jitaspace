"use client";

import { memo, useEffect, useRef } from "react";
import { Text, Title, UnstyledButton, VisuallyHidden } from "@mantine/core";
import { useReducedMotion } from "@mantine/hooks";

import { TypeAvatar } from "@jitaspace/eve-components";

import type { DiagramEdge, DiagramLayout } from "./diagramLayout";
import type { PiGraph, PiGraphNode, PiTrace } from "./schematics";
import { TIER_NAMES, tierLabel } from "./catalog";
import { describeNode } from "./schematics";
import classes from "./SchematicsDiagram.module.css";

/** The width the horizontal positions below are shares of. */
const WIDTH = 1280;

/** Where each column sits, by tier; the planets' key is "planets". */
const COLUMNS: Record<string, { x: number; width: number }> = {
  planets: { x: 0, width: 100 },
  0: { x: 158, width: 150 },
  1: { x: 364, width: 150 },
  2: { x: 570, width: 202 },
  3: { x: 842, width: 180 },
  4: { x: 1076, width: 204 },
};
const columnOf = (tier: number | null) =>
  COLUMNS[tier ?? "planets"] ?? { x: 0, width: 0 };
const percent = (x: number) => `${(x / WIDTH) * 100}%`;

/** A line from one box's right side to another's left, straight past any column between. */
function edgePath(edge: DiagramEdge, layout: DiagramLayout): string {
  return edge.points
    .map(({ column, y }, index) => {
      const { x, width } = columnOf(layout.columns[column]?.tier ?? null);
      if (index === 0) return `M${x + width} ${y}`;
      const previous = edge.points[index - 1];
      if (!previous) return "";
      const from = columnOf(layout.columns[previous.column]?.tier ?? null);
      const middle = (from.x + from.width + x) / 2;
      const curve = `C${middle} ${previous.y} ${middle} ${y} ${x} ${y}`;
      return index < edge.points.length - 1 ? `${curve}H${x + width}` : curve;
    })
    .join("");
}

const Lines = memo(
  ({ layout, faded }: Readonly<{ layout: DiagramLayout; faded: boolean }>) => (
    <svg
      className={classes.lines}
      data-faded={faded || undefined}
      viewBox={`0 0 ${WIDTH} ${layout.height}`}
      preserveAspectRatio="none"
      aria-hidden
    >
      {layout.edges.map((edge) => (
        <path
          key={`${edge.from}-${edge.to}`}
          className={classes.line}
          d={edgePath(edge, layout)}
        />
      ))}
    </svg>
  ),
);
Lines.displayName = "Lines";

function TracedLines({
  layout,
  activeId,
  trace,
}: Readonly<{ layout: DiagramLayout; activeId: number; trace: PiTrace }>) {
  return (
    <svg
      className={classes.lines}
      viewBox={`0 0 ${WIDTH} ${layout.height}`}
      preserveAspectRatio="none"
      aria-hidden
    >
      {layout.edges.map((edge) => {
        const upstream = edge.to === activeId || trace.upstream.has(edge.to);
        const downstream =
          edge.from === activeId || trace.downstream.has(edge.from);
        if (!upstream && !downstream) return null;
        return (
          <path
            key={`${edge.from}-${edge.to}`}
            className={classes.tracedLine}
            data-direction={upstream ? "upstream" : "downstream"}
            data-direct={
              edge.from === activeId || edge.to === activeId || undefined
            }
            d={edgePath(edge, layout)}
          />
        );
      })}
    </svg>
  );
}

type NodeState =
  | "active"
  | "upstream"
  | "downstream"
  | "match"
  | "faded"
  | undefined;

const DiagramNode = memo(
  ({
    node,
    description,
    state,
    selected,
    onSelect,
    onPreview,
  }: Readonly<{
    node: PiGraphNode;
    description: string;
    state: NodeState;
    selected: boolean;
    onSelect: (typeId: number) => void;
    onPreview: (typeId: number | null) => void;
  }>) => {
    const descriptionId = `pi-item-${node.typeId}`;
    return (
      <>
        <UnstyledButton
          className={classes.node}
          data-state={state}
          aria-pressed={selected}
          aria-describedby={descriptionId}
          title={node.name}
          onClick={() => onSelect(node.typeId)}
          onMouseEnter={() => onPreview(node.typeId)}
          onMouseLeave={() => onPreview(null)}
          onFocus={() => onPreview(node.typeId)}
          onBlur={() => onPreview(null)}
        >
          <TypeAvatar
            className={classes.icon}
            typeId={node.typeId}
            size={20}
            alt=""
          />
          <span className={classes.name}>{node.name}</span>
        </UnstyledButton>
        {/* What the lines say, for those who cannot see them. */}
        <VisuallyHidden id={descriptionId}>{description}</VisuallyHidden>
      </>
    );
  },
);
DiagramNode.displayName = "DiagramNode";

export interface SchematicsDiagramProps {
  graph: PiGraph;
  layout: DiagramLayout;
  /** The item whose production chain is drawn in colour. */
  activeId: number | null;
  trace: PiTrace | null;
  selectedId: number | null;
  /** Items the search found; null when nothing is searched for. */
  matches: ReadonlySet<number> | null;
  onSelect: (typeId: number) => void;
  onPreview: (typeId: number | null) => void;
}

/**
 * Planetary production from left to right: planets, the raw resources found on
 * them, then each tier of commodity, joined by what is made from what.
 */
export function SchematicsDiagram({
  graph,
  layout,
  activeId,
  trace,
  selectedId,
  matches,
  onSelect,
  onPreview,
}: Readonly<SchematicsDiagramProps>) {
  // An item can be chosen while it is out of view: from a link, or from the
  // details of another one. On a phone the diagram scrolls sideways too.
  const selectedRef = useRef<HTMLLIElement>(null);
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    if (selectedId === null) return;
    selectedRef.current?.scrollIntoView({
      block: "nearest",
      inline: "center",
      behavior: reducedMotion ? "auto" : "smooth",
    });
  }, [selectedId, reducedMotion]);

  const stateOf = (typeId: number): NodeState => {
    if (trace) {
      if (typeId === activeId) return "active";
      if (trace.upstream.has(typeId)) return "upstream";
      if (trace.downstream.has(typeId)) return "downstream";
      return "faded";
    }
    if (matches) return matches.has(typeId) ? "match" : "faded";
    return undefined;
  };

  return (
    <div className={classes.scroller}>
      <div className={classes.diagram}>
        <div className={classes.header}>
          {layout.columns.map(({ tier }) => (
            <div
              key={tier}
              className={classes.columnTitle}
              style={{ left: percent(columnOf(tier).x) }}
            >
              <Title order={2} size="h5" id={`pi-column-${tier ?? "planets"}`}>
                {tier === null ? "Planets" : tierLabel(tier)}
              </Title>
              <Text size="xs" c="dimmed">
                {tier === null ? "Where to extract" : TIER_NAMES[tier]}
              </Text>
            </div>
          ))}
        </div>
        <div className={classes.body} style={{ height: layout.height }}>
          <Lines layout={layout} faded={trace !== null || matches !== null} />
          {trace && activeId !== null && (
            <TracedLines layout={layout} activeId={activeId} trace={trace} />
          )}
          {layout.columns.map(({ tier, nodes }) => (
            <ul
              key={tier}
              className={classes.column}
              aria-labelledby={`pi-column-${tier ?? "planets"}`}
              style={{
                left: percent(columnOf(tier).x),
                width: percent(columnOf(tier).width),
              }}
            >
              {nodes.map(({ node, y }) => (
                <li
                  key={node.typeId}
                  ref={node.typeId === selectedId ? selectedRef : undefined}
                  className={classes.item}
                  style={{ top: y }}
                >
                  <DiagramNode
                    node={node}
                    description={describeNode(node, graph)}
                    state={stateOf(node.typeId)}
                    selected={node.typeId === selectedId}
                    onSelect={onSelect}
                    onPreview={onPreview}
                  />
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </div>
  );
}
