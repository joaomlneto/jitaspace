import type { PropsWithChildren } from "react";
import { Group, Text } from "@mantine/core";

/** A label on the left and its value on the right. */
export function InfoRow({
  label,
  children,
}: Readonly<PropsWithChildren<{ label: string }>>) {
  return (
    <Group justify="space-between">
      <Text>{label}</Text>
      {children}
    </Group>
  );
}
