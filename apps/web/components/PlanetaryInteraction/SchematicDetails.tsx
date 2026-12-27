"use client";

import type { PiGraph, PiGraphNode } from "./schematics";
import { TypeAnchor } from "~/components/Anchor";
import {
  DiagramDetails,
  formatCycleTime,
} from "~/components/ProductionDiagram";
import { perHour, tierLabel } from "./catalog";
import { formatNumber } from "./cells";

export interface SchematicDetailsProps {
  node: PiGraphNode;
  graph: PiGraph;
  onSelect: (typeId: number) => void;
  onClose: () => void;
}

/** The chosen planet's resources, or the chosen commodity's recipe and uses. */
export function SchematicDetails({
  node,
  graph,
  onSelect,
  onClose,
}: Readonly<SchematicDetailsProps>) {
  const { schematic } = node;
  const isPlanet = node.tier === null;
  const quantities = new Map(
    schematic?.inputs.map((input) => [input.typeId, input.quantity]),
  );
  const items = (typeIds: readonly number[]) =>
    typeIds.map((typeId) => ({
      typeId,
      name: graph.get(typeId)?.name ?? `#${typeId}`,
      quantity: quantities.get(typeId),
    }));

  return (
    <DiagramDetails
      typeId={node.typeId}
      title={node.name}
      badge={isPlanet ? "Planet" : tierLabel(node.tier)}
      summary={
        schematic?.output
          ? `Makes ${formatNumber(schematic.output.quantity)} every ${formatCycleTime(schematic.cycleTime)}, ${formatNumber(perHour(schematic.output.quantity, schematic.cycleTime))} per hour`
          : undefined
      }
      links={
        !isPlanet && (
          <TypeAnchor typeId={node.typeId} size="sm">
            Item page
          </TypeAnchor>
        )
      }
      lists={[
        {
          label: schematic ? "Made from" : "Found on",
          items: items(node.sources),
        },
        {
          label: isPlanet ? "Resources" : "Used in",
          items: items(node.targets),
        },
      ]}
      onSelect={onSelect}
      onClose={onClose}
    />
  );
}
