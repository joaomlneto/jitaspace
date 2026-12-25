"use client";

import { Radio, Stack } from "@mantine/core";

import type { FleetTransport } from "./fleetStore";
import { DirectLinkStates } from "./DirectLinkStates";
import { useFleetSettings } from "./fleetStore";

const TRANSPORTS: {
  value: FleetTransport;
  label: string;
  description: string;
}[] = [
  {
    value: "relay",
    label: "Through JitaSpace (recommended)",
    description:
      "Works on every network. What you share passes through our server, which passes it on, keeps it for a few minutes at most and never stores it in a database.",
  },
  {
    value: "direct",
    label: "Directly between browsers (experimental)",
    description:
      "What you share goes straight to the other pilots, and only to those who also chose this. They can see your IP address, even if you share nothing. Some networks do not allow it.",
  },
];

/** How what is shared reaches the other pilots. */
export function TransportChoice({
  characterIds,
}: Readonly<{ characterIds: number[] }>) {
  const settings = useFleetSettings();
  return (
    <>
      <Radio.Group
        label="How it gets there"
        value={settings.transport}
        onChange={(value) => {
          settings.setTransport(value);
        }}
      >
        <Stack gap="xs" mt={6}>
          {TRANSPORTS.map((transport) => (
            <Radio key={transport.value} {...transport} />
          ))}
        </Stack>
      </Radio.Group>
      {settings.transport === "direct" && (
        <DirectLinkStates characterIds={characterIds} />
      )}
    </>
  );
}
