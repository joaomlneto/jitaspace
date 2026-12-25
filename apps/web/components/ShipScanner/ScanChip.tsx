"use client";

import { Button, CloseButton, Group, Popover } from "@mantine/core";

import type { ShipFittingCardProps } from "~/components/Fitting";
import { ShipFittingCard } from "~/components/Fitting";

/** One of the scans pasted: opens what it saw, or takes it out again. */
export function ScanChip({
  id,
  shipTypeId,
  items,
  onRemove,
}: Readonly<{
  id: number;
  shipTypeId: number;
  items: ShipFittingCardProps["items"];
  onRemove: () => void;
}>) {
  return (
    <Group gap={2} wrap="nowrap">
      <Popover width={320} withArrow shadow="md">
        <Popover.Target>
          <Button size="compact-xs" variant="light">
            Scan {id}
          </Button>
        </Popover.Target>
        <Popover.Dropdown p={0}>
          <ShipFittingCard shipTypeId={shipTypeId} items={items} />
        </Popover.Dropdown>
      </Popover>
      <CloseButton
        size="sm"
        aria-label={`Remove scan ${id}`}
        onClick={onRemove}
      />
    </Group>
  );
}
