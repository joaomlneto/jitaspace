"use client";

import { Fragment, memo, useEffect, useLayoutEffect, useRef } from "react";
import { Text, Title, UnstyledButton, VisuallyHidden } from "@mantine/core";
import { useReducedMotion } from "@mantine/hooks";

import { TypeAvatar } from "@jitaspace/eve-components";

import type { DiagramNode as DiagramNodeData, DiagramTrace } from "./graph";
import type { DiagramEdge, DiagramLayout } from "./layout";
import classes from "./ProductionDiagram.module.css";

/** A line from one box's right side to another's left, straight past any column between. */
function edgePath(edge: DiagramEdge, layout: DiagramLayout): string[] {
  return edge.points.slice(1).map(({ column, y }, index) => {
    const previous = edge.points[index];
    const from = previous && layout.columns[previous.column];
    const to = layout.columns[column];
    if (!from || !to) return "";
    const start = from.x + from.width;
    const middle = (start + to.x) / 2;
    const curve = `M${start} ${previous.y}C${middle} ${previous.y} ${middle} ${y} ${to.x} ${y}`;
    const passesThrough = index < edge.points.length - 2;
    return passesThrough ? `${curve}H${to.x + to.width}` : curve;
  });
}

/**
 * Many lines as one path. Lines from one box share part of their way, and a
 * path is painted once however often it covers a spot: drawn one by one, the
 * see-through lines would add up to bright bands.
 */
const joinPaths = (edges: readonly DiagramEdge[], layout: DiagramLayout) =>
  [...new Set(edges.flatMap((edge) => edgePath(edge, layout)))].join("");

/** The width the columns' positions are shares of. */
const widthOf = ({ columns }: DiagramLayout) =>
  Math.max(1, ...columns.map(({ x, width }) => x + width));

const Lines = memo(
  ({ layout, faded }: Readonly<{ layout: DiagramLayout; faded: boolean }>) => (
    <svg
      className={classes.lines}
      data-faded={faded || undefined}
      viewBox={`0 0 ${widthOf(layout)} ${layout.height}`}
      preserveAspectRatio="none"
      aria-hidden
    >
      <path className={classes.line} d={joinPaths(layout.edges, layout)} />
    </svg>
  ),
);
Lines.displayName = "Lines";

function TracedLines({
  layout,
  activeId,
  trace,
}: Readonly<{ layout: DiagramLayout; activeId: number; trace: DiagramTrace }>) {
  const upstream = layout.edges.filter(
    (edge) => edge.to === activeId || trace.upstream.has(edge.to),
  );
  const downstream = layout.edges.filter(
    (edge) => edge.from === activeId || trace.downstream.has(edge.from),
  );
  const isDirect = (edge: DiagramEdge) =>
    edge.from === activeId || edge.to === activeId;
  return (
    <svg
      className={classes.lines}
      viewBox={`0 0 ${widthOf(layout)} ${layout.height}`}
      preserveAspectRatio="none"
      aria-hidden
    >
      {[
        { direction: "upstream", edges: upstream },
        { direction: "downstream", edges: downstream },
      ].map(({ direction, edges }) => (
        <Fragment key={direction}>
          <path
            className={classes.tracedLine}
            data-direction={direction}
            d={joinPaths(edges, layout)}
          />
          <path
            className={classes.tracedLine}
            data-direction={direction}
            data-direct
            d={joinPaths(edges.filter(isDirect), layout)}
          />
        </Fragment>
      ))}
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

const DiagramBox = memo(
  ({
    node,
    description,
    state,
    selected,
    onSelect,
    onPreview,
  }: Readonly<{
    node: DiagramNodeData;
    description: string;
    state: NodeState;
    selected: boolean;
    onSelect: (typeId: number) => void;
    onPreview: (typeId: number | null) => void;
  }>) => {
    const descriptionId = `diagram-item-${node.typeId}`;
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
DiagramBox.displayName = "DiagramBox";

export interface ProductionDiagramProps<N extends DiagramNodeData> {
  layout: DiagramLayout<N>;
  /** One item's place in the chain, in words. */
  describe: (node: N) => string;
  /** The item whose production chain is drawn in colour. */
  activeId: number | null;
  trace: DiagramTrace | null;
  selectedId: number | null;
  /** Items the search found; null when nothing is searched for. */
  matches?: ReadonlySet<number> | null;
  /** Scroll a long diagram in a box of its own, its column titles in view. */
  contained?: boolean;
  onSelect: (typeId: number) => void;
  onPreview: (typeId: number | null) => void;
}

/**
 * How things are made, from left to right: a column of items per step, joined
 * by what is made from what.
 */
export function ProductionDiagram<N extends DiagramNodeData>({
  layout,
  describe,
  activeId,
  trace,
  selectedId,
  matches = null,
  contained = false,
  onSelect,
  onPreview,
}: Readonly<ProductionDiagramProps<N>>) {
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

  // A long chain opens on the finished item and what goes straight into it,
  // not on the raw materials furthest from it.
  const scrollerRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!contained || !scroller) return;
    scroller.scrollLeft = scroller.scrollWidth;
    // The finished item is alone in its column, so halfway down.
    scroller.scrollTop = (scroller.scrollHeight - scroller.clientHeight) / 2;
  }, [contained, layout]);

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

  const total = widthOf(layout);
  const percent = (x: number) => `${(x / total) * 100}%`;

  return (
    <div
      ref={scrollerRef}
      className={classes.scroller}
      data-contained={contained || undefined}
    >
      <div
        className={classes.diagram}
        style={{ minWidth: total, maxWidth: contained ? total : undefined }}
      >
        <div className={classes.header}>
          {layout.columns.map(({ id, title, subtitle, x }) => (
            <div
              key={id}
              className={classes.columnTitle}
              style={{ left: percent(x) }}
            >
              <Title
                order={contained ? 3 : 2}
                size="h5"
                id={`diagram-column-${id}`}
              >
                {title}
              </Title>
              {subtitle && (
                <Text size="xs" c="dimmed">
                  {subtitle}
                </Text>
              )}
            </div>
          ))}
        </div>
        <div className={classes.body} style={{ height: layout.height }}>
          <Lines layout={layout} faded={trace !== null || matches !== null} />
          {trace && activeId !== null && (
            <TracedLines layout={layout} activeId={activeId} trace={trace} />
          )}
          {layout.columns.map(({ id, x, width, nodes }) => (
            <ul
              key={id}
              className={classes.column}
              aria-labelledby={`diagram-column-${id}`}
              style={{ left: percent(x), width: percent(width) }}
            >
              {nodes.map(({ node, y }) => (
                <li
                  key={node.typeId}
                  ref={node.typeId === selectedId ? selectedRef : undefined}
                  className={classes.item}
                  style={{ top: y }}
                >
                  <DiagramBox
                    node={node}
                    description={describe(node)}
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
