import { Box, Group, Text } from "@mantine/core";

import classes from "./ProductionDiagram.module.css";

const KEYS = [
  { direction: "upstream", label: "Made from" },
  { direction: "downstream", label: "Used in" },
];

/** What the two colours of a traced chain mean. */
export function DiagramLegend() {
  return (
    <Group gap="md">
      {KEYS.map(({ direction, label }) => (
        <Group key={direction} gap={6} wrap="nowrap">
          <Box className={classes.key} data-direction={direction} />
          <Text size="sm">{label}</Text>
        </Group>
      ))}
    </Group>
  );
}
