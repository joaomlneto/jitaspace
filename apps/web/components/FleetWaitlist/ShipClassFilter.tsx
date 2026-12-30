"use client";

import { Chip, Group } from "@mantine/core";

import type { groupShips } from "~/lib/fleet/rows";
import { GroupName } from "~/components/Text";

/** Narrows the waitlist to one class of ship. */
export function ShipClassFilter({
  groups,
  total,
  value,
  onChange,
}: Readonly<{
  groups: ReturnType<typeof groupShips>;
  total: number;
  /** A group's id, or `all`. */
  value: string;
  onChange: (value: string) => void;
}>) {
  return (
    <Chip.Group value={value} onChange={onChange}>
      <Group gap="xs" role="group" aria-label="Ship class">
        <Chip value="all" variant="light" size="xs">
          All {total}
        </Chip>
        {groups.map(({ groupId, count }) => (
          <Chip
            key={groupId ?? "other"}
            value={String(groupId)}
            variant="light"
            size="xs"
          >
            {groupId === undefined ? (
              "Other"
            ) : (
              <GroupName span inherit groupId={groupId} />
            )}{" "}
            {count}
          </Chip>
        ))}
      </Group>
    </Chip.Group>
  );
}
