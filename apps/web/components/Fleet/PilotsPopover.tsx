"use client";

import type { ReactNode } from "react";
import {
  Group,
  Popover,
  ScrollArea,
  Stack,
  Text,
  UnstyledButton,
} from "@mantine/core";

import {
  EveEntityAvatar,
  EveEntityName,
  SolarSystemName,
  TypeName,
} from "@jitaspace/eve-components";

import type { FleetRow } from "~/lib/fleet/rows";
import { EveEntityAnchor } from "~/components/Anchor";
import classes from "./Fleet.module.css";

/** A button that opens the list of pilots behind a count. */
export function PilotsPopover({
  label,
  buttonLabel,
  rows,
  detail,
  children,
}: Readonly<{
  /** What the list is, for screen readers. */
  label: string;
  /** What the button is, where its own text does not say enough. */
  buttonLabel?: string;
  rows: FleetRow[];
  /** What to say about each pilot, beside their name. */
  detail: "ship" | "system";
  children: ReactNode;
}>) {
  return (
    <Popover withArrow withinPortal position="bottom" trapFocus>
      <Popover.Target>
        <UnstyledButton aria-label={buttonLabel} className={classes.tile}>
          {children}
        </UnstyledButton>
      </Popover.Target>
      <Popover.Dropdown p="xs" aria-label={label}>
        <ScrollArea.Autosize mah={280}>
          {/* Room for the focus outline, which the scroll area would cut. */}
          <Stack gap="xs" p={4}>
            {rows.map(({ characterId, shipTypeId, solarSystemId }) => (
              <Group key={characterId} gap="xs" wrap="nowrap">
                <EveEntityAvatar
                  entityId={characterId}
                  category="character"
                  size="sm"
                  alt=""
                />
                <Stack gap={0}>
                  <EveEntityAnchor
                    size="sm"
                    entityId={characterId}
                    category="character"
                  >
                    <EveEntityName
                      span
                      inherit
                      entityId={characterId}
                      category="character"
                    />
                  </EveEntityAnchor>
                  <Text size="xs" className={classes.secondary}>
                    {detail === "ship" && shipTypeId !== undefined && (
                      <TypeName span inherit typeId={shipTypeId} />
                    )}
                    {detail === "system" && solarSystemId !== undefined && (
                      <SolarSystemName
                        span
                        inherit
                        solarSystemId={solarSystemId}
                      />
                    )}
                  </Text>
                </Stack>
              </Group>
            ))}
          </Stack>
        </ScrollArea.Autosize>
      </Popover.Dropdown>
    </Popover>
  );
}
