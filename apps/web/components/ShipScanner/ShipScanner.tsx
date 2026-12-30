"use client";

import type { ClipboardEvent, ReactNode } from "react";
import { useMemo, useRef, useState } from "react";
import {
  Button,
  Group,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
} from "@mantine/core";
import { showNotification } from "@mantine/notifications";

import { EveEntitySelect } from "@jitaspace/eve-components";

import type { ScannableShip } from "./readShips";
import type { SharedFit } from "~/lib/fleet/share";
import type { ShipScan } from "~/lib/shipScan";
import { ShipFittingCard } from "~/components/Fitting";
import { parseShipScan } from "~/lib/shipScan";
import { ScanChip } from "./ScanChip";
import { useScannedFit } from "./useScannedFit";

/** Shown until a ship is picked. */
const CAPSULE = 670;

export interface ShipScannerProps {
  ships: ScannableShip[];
  /** What to do with the result, once a ship is picked and it has modules. */
  actions?: (fit: Omit<SharedFit, "id">) => ReactNode;
}

/** Merges several Ship Scanner results, pasted from EVE, into one fitting. */
export function ShipScanner({ ships, actions }: Readonly<ShipScannerProps>) {
  const [shipTypeId, setShipTypeId] = useState<number>();
  const [scans, setScans] = useState<{ id: number; scan: ShipScan }[]>([]);
  const nextId = useRef(1);
  const pasteRef = useRef<HTMLTextAreaElement>(null);

  const parsed = useMemo(() => scans.map(({ scan }) => scan), [scans]);
  const { items, itemsOf, unknown, isComplete, isError } =
    useScannedFit(parsed);
  const shipName = ships.find(({ id }) => id === shipTypeId)?.name;

  const onPaste = (event: ClipboardEvent) => {
    const scan = parseShipScan(event.clipboardData.getData("text"));
    if (!scan) {
      // Anything else is meant for the field it was pasted into.
      if (event.target !== pasteRef.current) return;
      event.preventDefault();
      showNotification({
        color: "red",
        closeButtonProps: { "aria-label": "Dismiss" },
        title: "That is not a ship scan",
        message:
          "Copy the results from the Ship Scanner's window in EVE, then paste them here.",
      });
      return;
    }
    event.preventDefault();
    const id = nextId.current++;
    setScans((current) => [...current, { id, scan }]);
  };

  return (
    <SimpleGrid cols={{ base: 1, xs: 2 }} onPaste={onPaste}>
      <Stack>
        <EveEntitySelect
          label="Ship"
          searchable
          placeholder="Which ship are you scanning?"
          entityIds={ships}
          value={shipTypeId?.toString() ?? null}
          onChange={(value) => {
            setShipTypeId(value ? Number(value) : undefined);
            if (value) pasteRef.current?.focus();
          }}
        />
        <Textarea
          ref={pasteRef}
          label="Scan results"
          description="Paste one scan after another. Each one shows different modules."
          placeholder="Paste a scan here"
          rows={4}
          // Holds nothing: a pasted scan joins the list below.
          value=""
          onChange={() => undefined}
        />
        {scans.length > 0 && (
          <Group gap="xs">
            {scans.map(({ id, scan }) => (
              <ScanChip
                key={id}
                id={id}
                shipTypeId={shipTypeId ?? CAPSULE}
                items={itemsOf(scan)}
                onRemove={() =>
                  setScans((current) =>
                    current.filter((other) => other.id !== id),
                  )
                }
              />
            ))}
            <Button
              size="compact-xs"
              variant="default"
              onClick={() => setScans([])}
            >
              Clear all
            </Button>
          </Group>
        )}
      </Stack>
      <Stack gap="xs">
        <ShipFittingCard shipTypeId={shipTypeId ?? CAPSULE} items={items} />
        {isError && (
          <Text size="sm" role="alert">
            EVE did not say which modules these are. Try again in a moment.
          </Text>
        )}
        {isComplete && unknown.length > 0 && (
          <Text size="sm">
            EVE does not know these by name, so they are left out:{" "}
            {unknown.join(", ")}
          </Text>
        )}
        {isComplete &&
          shipTypeId !== undefined &&
          items.length > 0 &&
          actions?.({
            name: `Scanned ${shipName ?? "ship"}`,
            shipTypeId,
            items,
          })}
      </Stack>
    </SimpleGrid>
  );
}
