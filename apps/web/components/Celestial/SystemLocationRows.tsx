import { Group } from "@mantine/core";

import { SolarSystemSecurityStatusBadge } from "@jitaspace/ui";

import type { SystemLocation } from "~/lib/systemLocation";
import {
  ConstellationAnchor,
  RegionAnchor,
  SolarSystemAnchor,
} from "~/components/Anchor";
import { InfoRow } from "./InfoRow";

/** The solar system, constellation and region a star or planet is in. */
export function SystemLocationRows({
  system,
}: Readonly<{ system: SystemLocation }>) {
  return (
    <>
      <InfoRow label="Solar System">
        <Group gap="xs">
          <SolarSystemSecurityStatusBadge
            securityStatus={system.securityStatus}
            size="sm"
          />
          <SolarSystemAnchor solarSystemId={system.id}>
            {system.name}
          </SolarSystemAnchor>
        </Group>
      </InfoRow>
      <InfoRow label="Constellation">
        <ConstellationAnchor constellationId={system.constellation.id}>
          {system.constellation.name}
        </ConstellationAnchor>
      </InfoRow>
      {system.region && (
        <InfoRow label="Region">
          <RegionAnchor regionId={system.region.id}>
            {system.region.name}
          </RegionAnchor>
        </InfoRow>
      )}
    </>
  );
}
