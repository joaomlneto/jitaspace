"use client";

import type { ReactNode } from "react";
import { Group, Stack, Text } from "@mantine/core";

import { EveEntityAvatar } from "@jitaspace/eve-components";

import classes from "./Fleet.module.css";

/** One labelled fact about the fleet. */
export function Fact({
  label,
  characterId,
  children,
}: Readonly<{
  label: string;
  /** Whose portrait goes beside it, where the fact is about a pilot. */
  characterId?: number;
  children: ReactNode;
}>) {
  return (
    <Group gap="sm" wrap="nowrap" align="flex-start">
      {characterId !== undefined && (
        <EveEntityAvatar
          entityId={characterId}
          category="character"
          size="md"
          alt=""
        />
      )}
      <Stack gap={0}>
        <Text size="xs" className={classes.secondary}>
          {label}
        </Text>
        <Text size="sm" component="div" fw={500}>
          {children}
        </Text>
      </Stack>
    </Group>
  );
}
