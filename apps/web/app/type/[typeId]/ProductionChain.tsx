"use client";

import { useCallback, useMemo, useState } from "react";
import { Group, Stack, Text } from "@mantine/core";

import type { ChainNode, TypeProduction } from "~/lib/production";
import { TypeAnchor } from "~/components/Anchor";
import {
  DiagramDetails,
  DiagramLegend,
  formatCycleTime,
  layoutDiagram,
  ProductionDiagram,
  traceGraph,
} from "~/components/ProductionDiagram";
import {
  buildProductionChain,
  describeChainNode,
  METHOD_LABELS,
} from "~/lib/production";

const COLUMN_WIDTH = 232;
const COLUMN_GAP = 52;

/** One column per step, the finished item last. */
function layoutChain(chain: ReadonlyMap<number, ChainNode>) {
  const nodes = [...chain.values()];
  const steps = Math.max(0, ...nodes.map((node) => node.stepsLeft));
  return layoutDiagram(
    Array.from({ length: steps + 1 }, (_, index) => {
      const isLast = index === steps;
      return {
        column: {
          id: String(index),
          title: isLast ? "Result" : `Step ${index + 1}`,
          x: index * (COLUMN_WIDTH + COLUMN_GAP),
          width: COLUMN_WIDTH,
        },
        nodes: nodes.filter((node) => node.stepsLeft === steps - index),
      };
    }),
  );
}

/**
 * Everything that goes into an item, down to the raw materials, as a diagram.
 * Pointing at an item shows its part of the chain; choosing it keeps that
 * shown and lists its recipe.
 */
export function ProductionChain({
  typeId,
  production,
}: Readonly<{ typeId: number; production: TypeProduction }>) {
  const [chosenId, setChosenId] = useState<number | null>(null);
  const [previewId, setPreviewId] = useState<number | null>(null);

  const chain = useMemo(
    () => buildProductionChain(typeId, production),
    [typeId, production],
  );
  const layout = useMemo(() => layoutChain(chain), [chain]);
  const activeId = chosenId ?? previewId;
  const trace = useMemo(
    () => (activeId === null ? null : traceGraph(chain, activeId)),
    [chain, activeId],
  );
  const describe = useCallback(
    (node: ChainNode) => describeChainNode(node, chain),
    [chain],
  );
  const toggle = useCallback(
    (id: number) => setChosenId((current) => (current === id ? null : id)),
    [],
  );

  const chosen = chosenId === null ? undefined : chain.get(chosenId);
  const quantities = new Map(
    chosen?.recipe?.inputs.map((input) => [input.typeId, input.quantity]),
  );
  const items = (typeIds: readonly number[]) =>
    typeIds.map((id) => ({
      typeId: id,
      name: chain.get(id)?.name ?? `#${id}`,
      quantity: quantities.get(id),
    }));

  return (
    <Stack>
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          Choose an item to follow its part of the chain and see its recipe.
        </Text>
        <DiagramLegend />
      </Group>
      <ProductionDiagram
        contained
        layout={layout}
        describe={describe}
        activeId={activeId}
        trace={trace}
        selectedId={chosenId}
        onSelect={toggle}
        onPreview={setPreviewId}
      />
      {chosen && (
        <DiagramDetails
          typeId={chosen.typeId}
          title={chosen.name}
          badge={
            chosen.recipe ? METHOD_LABELS[chosen.recipe.method] : "Raw material"
          }
          summary={
            chosen.recipe
              ? `Makes ${chosen.recipe.quantity.toLocaleString("en-US")} in ${formatCycleTime(chosen.recipe.time)}`
              : undefined
          }
          links={
            <>
              {chosen.typeId !== typeId && (
                <TypeAnchor typeId={chosen.typeId} size="sm">
                  Item page
                </TypeAnchor>
              )}
              {chosen.recipe?.blueprintTypeId != null && (
                <TypeAnchor typeId={chosen.recipe.blueprintTypeId} size="sm">
                  {chosen.recipe.method === "reaction"
                    ? "Reaction formula"
                    : "Blueprint"}
                </TypeAnchor>
              )}
            </>
          }
          lists={[
            { label: "Made from", items: items(chosen.sources) },
            { label: "Used in", items: items(chosen.targets) },
          ]}
          onSelect={toggle}
          onClose={() => setChosenId(null)}
        />
      )}
    </Stack>
  );
}
