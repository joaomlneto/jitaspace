"use client";

import { Container, Group, Stack, Text, Title } from "@mantine/core";

import { TypeAvatar } from "@jitaspace/eve-components";

import type { ScannableShip } from "~/components/ShipScanner/readShips";
import { TypeAnchor } from "~/components/Anchor";
import { ShipScanner } from "~/components/ShipScanner/ShipScanner";

const SHIP_SCANNER_TYPE_ID = 443;

export default function ShipScannerPage({
  ships,
}: Readonly<{ ships: ScannableShip[] }>) {
  return (
    <Container size="sm">
      <Stack>
        <Group>
          <TypeAvatar typeId={SHIP_SCANNER_TYPE_ID} size={48} alt="" />
          <Title>Ship Scanning Helper</Title>
        </Group>
        <Text>
          One scan with a{" "}
          <TypeAnchor typeId={SHIP_SCANNER_TYPE_ID} target="_blank">
            Ship Scanner
          </TypeAnchor>{" "}
          shows only some of a ship&apos;s modules. Paste several here to
          combine them into one fitting.
        </Text>
        <ShipScanner ships={ships} />
      </Stack>
    </Container>
  );
}
