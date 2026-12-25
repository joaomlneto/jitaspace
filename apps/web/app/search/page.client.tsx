"use client";

import { Suspense, useEffect, useRef } from "react";
import {
  Container,
  Group,
  Stack,
  Text,
  TextInput,
  Title,
  UnstyledButton,
} from "@mantine/core";
import { debounce, parseAsString, useQueryState } from "nuqs";

import { SystemSearchIcon } from "@jitaspace/eve-icons";

import { PageSkeleton } from "~/components/PageSkeleton";
import { SearchScopeNotice } from "~/components/Spotlight/SearchScopeNotice";
import { useSearchActions } from "~/components/Spotlight/useSearchActions";

/**
 * Standalone counterpart to the Spotlight modal, reusing the exact same action
 * logic (`useSearchActions`). It exists primarily as a navigable destination —
 * e.g. the "Search" PWA shortcut and the header search on touch devices — where
 * opening a modal isn't appropriate.
 */
function SearchView() {
  // `q` was previously read once on mount and never written back, so typing
  // left the URL stale and a refresh emptied the box. nuqs keeps both
  // directions in sync; the URL write is debounced so a burst of keystrokes
  // doesn't churn history (the ESI call is separately debounced inside
  // useSearchActions, so this only affects the address bar).
  const [query, setQuery] = useQueryState(
    "q",
    parseAsString
      .withDefault("")
      .withOptions({ history: "replace", limitUrlUpdates: debounce(300) }),
  );
  const { filteredActions, ungrouped, groups, canSearchEntities } =
    useSearchActions(query);

  // Focus the search box on mount (this is a dedicated search destination).
  // Done via ref rather than the autoFocus attribute, which is an a11y smell.
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <Container size="sm">
      <Stack gap="md">
        <Title order={1} size="h2">
          Search
        </Title>
        <TextInput
          ref={inputRef}
          size="md"
          aria-label="Search"
          leftSection={
            <SystemSearchIcon size={18} color="currentColor" alt="" />
          }
          placeholder="Search characters, corporations, items, tools…"
          value={query}
          onChange={(event) => void setQuery(event.currentTarget.value)}
        />

        {!canSearchEntities && <SearchScopeNotice />}

        {filteredActions.length > 0 ? (
          <Stack gap="lg">
            {ungrouped.length > 0 && <SearchActionList actions={ungrouped} />}
            {Object.entries(groups).map(([groupName, groupActions]) => (
              <Stack key={groupName} gap="xs">
                <Text size="xs" tt="uppercase" c="dimmed" fw={700}>
                  {groupName}
                </Text>
                <SearchActionList actions={groupActions} />
              </Stack>
            ))}
          </Stack>
        ) : (
          <Text c="dimmed">No results found</Text>
        )}
      </Stack>
    </Container>
  );
}

function SearchActionList({
  actions,
}: Readonly<{
  actions: ReturnType<typeof useSearchActions>["filteredActions"];
}>) {
  return (
    <Stack gap={4}>
      {actions.map(({ id, label, description, leftSection, onClick }) => (
        <UnstyledButton
          key={id}
          onClick={onClick}
          p="xs"
          style={{ borderRadius: "var(--mantine-radius-sm)" }}
        >
          <Group wrap="nowrap">
            {leftSection}
            <Stack gap={0}>
              <Text>{label}</Text>
              {description ? (
                <Text size="xs" c="dimmed">
                  {description}
                </Text>
              ) : null}
            </Stack>
          </Group>
        </UnstyledButton>
      ))}
    </Stack>
  );
}

export default function PageClient() {
  // useSearchParams requires a Suspense boundary in the App Router. The
  // fallback is what the server HTML shows, so it holds the page's height:
  // with nothing there, the footer would show until the search view mounts.
  return (
    <Suspense fallback={<PageSkeleton size="sm" />}>
      <SearchView />
    </Suspense>
  );
}
