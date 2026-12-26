"use client";

import { memo, useCallback, useMemo, useState } from "react";
import { Box, Group, Stack, Text, TextInput } from "@mantine/core";
import { useDebouncedCallback } from "@mantine/hooks";
import { parseAsInteger, parseAsString, useQueryState } from "nuqs";

import { SystemSearchIcon } from "@jitaspace/eve-icons";

import type { PiCatalog } from "./catalog";
import { layoutPiGraph } from "./diagramLayout";
import { SchematicDetails } from "./SchematicDetails";
import { buildPiGraph, tracePiGraph } from "./schematics";
import { SchematicsDiagram } from "./SchematicsDiagram";
import classes from "./SchematicsDiagram.module.css";

/** The line under the search box: what it found, or how to begin. */
function searchSummary(matches: ReadonlySet<number> | null): string {
  if (matches === null)
    return "Choose a planet or commodity to follow its production chain.";
  if (matches.size === 0) return "Nothing matches your search.";
  return matches.size === 1 ? "1 match" : `${matches.size} matches`;
}

/**
 * Every schematic as one diagram, with a search box. Pointing at an item shows
 * its production chain; choosing it keeps the chain shown and lists its recipe.
 * The search and the chosen item are kept in the URL.
 */
export const SchematicsBrowser = memo(
  ({ catalog }: Readonly<{ catalog: PiCatalog }>) => {
    const [query, setQuery] = useQueryState("q", parseAsString.withDefault(""));
    // The box filters as you type; the URL follows once typing pauses, so a
    // keystroke never waits on a history update.
    const [text, setText] = useState(query);
    // The URL value the box last agreed with. When the URL changes on its own
    // (it is only read after hydration, and back/forward change it too), the
    // box follows; when the change is our own write, there is nothing to do.
    const [syncedQuery, setSyncedQuery] = useState(query);
    if (query !== syncedQuery) {
      setSyncedQuery(query);
      setText(query);
    }
    const writeQuery = useDebouncedCallback((value: string) => {
      setSyncedQuery(value);
      void setQuery(value || null);
    }, 300);
    const [item, setItem] = useQueryState("item", parseAsInteger);
    const [previewId, setPreviewId] = useState<number | null>(null);

    const graph = useMemo(() => buildPiGraph(catalog), [catalog]);
    const layout = useMemo(() => layoutPiGraph(graph), [graph]);

    // An id in a hand-edited URL that names nothing here selects nothing.
    const selected = item === null ? null : (graph.get(item) ?? null);
    const selectedId = selected?.typeId ?? null;

    const matches = useMemo(() => {
      const needle = text.trim().toLowerCase();
      if (needle === "") return null;
      return new Set(
        [...graph.values()]
          .filter((node) => node.name.toLowerCase().includes(needle))
          .map((node) => node.typeId),
      );
    }, [graph, text]);
    const onlyMatch = matches?.size === 1 ? [...matches][0] : undefined;

    // A chosen item holds the diagram still; otherwise it follows the pointer,
    // then a search that found exactly one item.
    const activeId = selectedId ?? previewId ?? onlyMatch ?? null;
    const trace = useMemo(
      () => (activeId === null ? null : tracePiGraph(graph, activeId)),
      [graph, activeId],
    );

    const toggle = useCallback(
      (typeId: number) =>
        void setItem((current) => (current === typeId ? null : typeId)),
      [setItem],
    );

    if (catalog.schematics.length === 0) {
      return (
        <Text c="dimmed">
          Schematics are not available right now. Please try again later.
        </Text>
      );
    }

    return (
      <Stack>
        <Group align="flex-end" justify="space-between">
          <TextInput
            label="Search"
            placeholder="Planet or commodity"
            leftSection={
              <SystemSearchIcon size={16} color="currentColor" alt="" />
            }
            value={text}
            onChange={(event) => {
              setText(event.currentTarget.value);
              writeQuery(event.currentTarget.value);
              // A search looks at the whole diagram again.
              if (item !== null) void setItem(null);
            }}
            w={{ base: "100%", sm: 280 }}
          />
          <Group gap="md">
            <Group gap={6} wrap="nowrap">
              <Box className={classes.key} data-direction="upstream" />
              <Text size="sm">Made from</Text>
            </Group>
            <Group gap={6} wrap="nowrap">
              <Box className={classes.key} data-direction="downstream" />
              <Text size="sm">Used in</Text>
            </Group>
          </Group>
        </Group>

        <Text size="sm" c="dimmed" aria-live="polite">
          {searchSummary(matches)}
        </Text>

        <SchematicsDiagram
          graph={graph}
          layout={layout}
          activeId={activeId}
          trace={trace}
          selectedId={selectedId}
          matches={matches}
          onSelect={toggle}
          onPreview={setPreviewId}
        />

        {selected && (
          <SchematicDetails
            node={selected}
            graph={graph}
            onSelect={toggle}
            onClose={() => void setItem(null)}
          />
        )}
      </Stack>
    );
  },
);
SchematicsBrowser.displayName = "SchematicsBrowser";
