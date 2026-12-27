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

import classes from "./ProductionDiagram.module.css";

export interface DiagramDetailsList {
  label: string;
  items: { typeId: number; name: string; quantity?: number }[];
}

export interface DiagramDetailsProps {
  typeId: number;
  title: string;
  badge: string;
  /** What making it takes, in a line. */
  summary?: string;
  /** Links to more about it. */
  links?: ReactNode;
  lists: DiagramDetailsList[];
  onSelect: (typeId: number) => void;
  onClose: () => void;
}

/**
 * The chosen item's recipe and uses. It names only its direct neighbours, each
 * a button that moves the selection along the chain; the diagram shows the rest.
 */
export function DiagramDetails({
  typeId,
  title,
  badge,
  summary,
  links,
  lists,
  onSelect,
  onClose,
}: Readonly<DiagramDetailsProps>) {
  return (
    <Paper
      withBorder
      shadow="md"
      p="md"
      radius="md"
      // The EVE theme's papers are see-through, and the diagram is behind it.
      bg="body"
      component="section"
      aria-labelledby="diagram-details-title"
      className={classes.details}
    >
      <Stack gap="sm">
        <Group justify="space-between" wrap="nowrap" align="flex-start">
          <Group gap="sm">
            <TypeAvatar typeId={typeId} size="md" alt="" />
            <Title order={2} size="h4" id="diagram-details-title">
              {title}
            </Title>
            <Badge variant="light" color="gray">
              {badge}
            </Badge>
            {summary && (
              <Text size="sm" c="dimmed">
                {summary}
              </Text>
            )}
            {links}
          </Group>
          <CloseButton aria-label="Clear selection" onClick={onClose} />
        </Group>
        <Group gap="xl" align="flex-start">
          {lists
            .filter(({ items }) => items.length > 0)
            .map(({ label, items }) => (
              <Stack key={label} gap={4}>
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
                  {items.map((item) => (
                    <Group
                      key={item.typeId}
                      component="li"
                      gap={6}
                      wrap="nowrap"
                    >
                      <TypeAvatar typeId={item.typeId} size={20} alt="" />
                      <Text size="sm">
                        {item.quantity !== undefined &&
                          `${item.quantity.toLocaleString("en-US")} × `}
                        <Anchor
                          component="button"
                          type="button"
                          size="sm"
                          onClick={() => onSelect(item.typeId)}
                        >
                          {item.name}
                        </Anchor>
                      </Text>
                    </Group>
                  ))}
                </Group>
              </Stack>
            ))}
        </Group>
      </Stack>
    </Paper>
  );
}
