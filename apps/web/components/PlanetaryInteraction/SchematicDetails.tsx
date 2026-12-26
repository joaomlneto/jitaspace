"use client";

import type { ReactNode } from "react";
import {
  Anchor,
  Badge,
  CloseButton,
  Group,
  Paper,
  Stack,
  Text,
  Title,
} from "@mantine/core";

import { TypeAvatar } from "@jitaspace/eve-components";

import type { PiGraph, PiGraphNode } from "./schematics";
import { TypeAnchor } from "~/components/Anchor";
import { perHour, tierLabel } from "./catalog";
import { formatNumber } from "./cells";
import { formatCycleTime } from "./schematics";
import classes from "./SchematicsDiagram.module.css";

export interface SchematicDetailsProps {
  node: PiGraphNode;
  graph: PiGraph;
  onSelect: (typeId: number) => void;
  onClose: () => void;
}

/**
 * The chosen item's recipe and uses. It names only its direct neighbours, each
 * a button that moves the selection along the chain; the diagram shows the rest.
 */
export function SchematicDetails({
  node,
  graph,
  onSelect,
  onClose,
}: Readonly<SchematicDetailsProps>) {
  const { schematic } = node;
  const quantities = new Map(
    schematic?.inputs.map((input) => [input.typeId, input.quantity]),
  );

  const items = (label: string, typeIds: readonly number[]): ReactNode =>
    typeIds.length > 0 && (
      <Stack gap={4}>
        <Text size="xs" fw={600} c="dimmed">
          {label}
        </Text>
        <Group
          component="ul"
          gap="4px var(--mantine-spacing-sm)"
          m={0}
          p={0}
          style={{ listStyle: "none" }}
        >
          {typeIds.map((id) => {
            const quantity = quantities.get(id);
            return (
              <Group key={id} component="li" gap={6} wrap="nowrap">
                <TypeAvatar typeId={id} size={20} alt="" />
                <Text size="sm">
                  {quantity !== undefined && `${formatNumber(quantity)} × `}
                  <Anchor
                    component="button"
                    type="button"
                    size="sm"
                    onClick={() => onSelect(id)}
                  >
                    {graph.get(id)?.name}
                  </Anchor>
                </Text>
              </Group>
            );
          })}
        </Group>
      </Stack>
    );

  return (
    <Paper
      withBorder
      shadow="md"
      p="md"
      radius="md"
      // The EVE theme's papers are see-through, and the diagram is behind it.
      bg="body"
      component="section"
      aria-labelledby="pi-details-title"
      className={classes.details}
    >
      <Stack gap="sm">
        <Group justify="space-between" wrap="nowrap" align="flex-start">
          <Group gap="sm">
            <TypeAvatar typeId={node.typeId} size="md" alt="" />
            <Title order={2} size="h4" id="pi-details-title">
              {node.name}
            </Title>
            <Badge variant="light" color="gray">
              {node.tier === null ? "Planet" : tierLabel(node.tier)}
            </Badge>
            {schematic?.output && (
              <Text size="sm" c="dimmed">
                {`Makes ${formatNumber(schematic.output.quantity)} every ${formatCycleTime(schematic.cycleTime)}, ${formatNumber(perHour(schematic.output.quantity, schematic.cycleTime))} per hour`}
              </Text>
            )}
            {node.tier !== null && (
              <TypeAnchor typeId={node.typeId} size="sm">
                Item page
              </TypeAnchor>
            )}
          </Group>
          <CloseButton aria-label="Clear selection" onClick={onClose} />
        </Group>
        <Group gap="xl" align="flex-start">
          {items(schematic ? "Made from" : "Found on", node.sources)}
          {items(node.tier === null ? "Resources" : "Used in", node.targets)}
        </Group>
      </Stack>
    </Paper>
  );
}
