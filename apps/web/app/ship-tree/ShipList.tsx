import { Fragment } from "react";
import { Box, Stack, Text, Title } from "@mantine/core";

import type { ShipTreeFactionShips } from "./data";
import { FactionAnchor, TypeAnchor } from "~/components/Anchor";

/**
 * Every ship in the trees as text and links, by faction and ship class. Closed
 * until asked for: the tree above shows the same ships better. A native
 * `<details>` keeps the links in the page's HTML while it is closed.
 */
export function ShipList({
  factions,
}: Readonly<{ factions: ShipTreeFactionShips[] }>) {
  return (
    <details>
      <summary style={{ cursor: "pointer" }}>
        <Title order={2} size="h5" display="inline">
          All ships as a list
        </Title>
      </summary>
      {/* Columns, not a grid: an empire has 40 ship classes, ORE a handful. */}
      <Box
        mt="md"
        style={{ columns: "22rem", columnGap: "var(--mantine-spacing-xl)" }}
      >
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
    </details>
  );
}
