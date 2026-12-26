import { Fragment } from "react";
import { Box, Stack, Text, Title } from "@mantine/core";

import type { ShipTreeFactionShips } from "./data";
import { FactionAnchor, TypeAnchor } from "~/components/Anchor";

/** Every ship in the trees as text and links, by faction and ship class. */
export function ShipList({
  factions,
}: Readonly<{ factions: ShipTreeFactionShips[] }>) {
  return (
    <Stack gap="md">
      <Title order={2} size="h3">
        Ships by faction
      </Title>
      <Text>
        Each faction in EVE Online has its own ship tree, from its first
        frigates to its largest hulls. Pick a faction above to see how its ships
        branch, or open a ship below for its attributes, bonuses and market
        price.
      </Text>
      {/* Columns, not a grid: an empire has 40 ship classes, ORE a handful. */}
      <Box style={{ columns: "22rem", columnGap: "var(--mantine-spacing-xl)" }}>
        {factions.map(({ faction, groups }) => (
          <Stack
            key={faction.id}
            gap={4}
            pb="xl"
            style={{ breakInside: "avoid" }}
          >
            <Title order={3} size="h4">
              <FactionAnchor factionId={faction.id}>
                {faction.name}
              </FactionAnchor>
            </Title>
            {groups.map((group) => (
              <Text key={group.shipTreeGroupId} size="sm">
                <Text span inherit c="dimmed">
                  {group.name}:
                </Text>{" "}
                {group.ships.map((ship, index) => (
                  <Fragment key={ship.typeId}>
                    {index > 0 && ", "}
                    <TypeAnchor typeId={ship.typeId}>{ship.name}</TypeAnchor>
                  </Fragment>
                ))}
              </Text>
            ))}
          </Stack>
        ))}
      </Box>
    </Stack>
  );
}
