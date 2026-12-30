"use client";

import { Grid } from "@mantine/core";

import type { FleetRow } from "~/lib/fleet/rows";
import { FleetShips } from "./FleetShips";
import { FleetSystems } from "./FleetSystems";

/** What the fleet flies, and where it is. */
export function FleetComposition({ rows }: Readonly<{ rows: FleetRow[] }>) {
  return (
    <Grid>
      <Grid.Col span={{ base: 12, md: 8 }}>
        <FleetShips rows={rows} />
      </Grid.Col>
      <Grid.Col span={{ base: 12, md: 4 }}>
        <FleetSystems rows={rows} />
      </Grid.Col>
    </Grid>
  );
}
