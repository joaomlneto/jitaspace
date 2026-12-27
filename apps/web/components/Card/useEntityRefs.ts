"use client";

import { useCallback, useMemo } from "react";

import type { EntityRef } from "@jitaspace/ui";
import { useEsiNameLookup } from "@jitaspace/hooks";

import { stripEveMarkup } from "~/lib/eveMarkup";

/**
 * Resolves the names of every entity a card refers to in one lookup, and
 * returns a function turning an id into the `EntityRef` the cards take: the id
 * with its name once known (`null` if ESI cannot resolve it), `undefined`
 * without an id.
 */
export const useEntityRefs = (ids: readonly (number | null | undefined)[]) => {
  const key = ids.filter((id) => typeof id === "number" && id > 0).join(",");
  const entries = useMemo(
    () =>
      key === ""
        ? []
        : [...new Set(key.split(",").map(Number))].map((id) => ({ id })),
    [key],
  );
  const names = useEsiNameLookup(entries);

  return useCallback(
    (id?: number | null): EntityRef | undefined => {
      if (typeof id !== "number" || id <= 0) return undefined;
      const entry = names[id.toString()];
      const failed = entry?.status === "error" ? null : undefined;
      return { id, name: entry?.value?.name ?? failed };
    },
    [names],
  );
};

/**
 * What a card shows of an entity whose own data failed to load: its name, from
 * the name lookup. `undefined` (still loading) until the request has failed.
 */
export const failedEntity = (isError: boolean, entity?: EntityRef) =>
  isError ? { name: entity?.name } : undefined;

/**
 * EVE's rich text (descriptions) as plain text for a card, as the game client
 * shows it; `undefined` when nothing is left.
 */
export const plainText = (value?: string) => {
  const text = value === undefined ? undefined : stripEveMarkup(value);
  return text === "" ? undefined : text;
};
