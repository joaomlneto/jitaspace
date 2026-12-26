"use client";

import type {
  LocalizedRecord,
  PlanetSchematicsRecord,
} from "@jitaspace/sde-client";

import { useSdeRecord, useSdeRecords } from "../useSde";

/**
 * A planetary-industry schematic from the SDE: its name, how long a run takes
 * (`cycleTime`, in seconds), and the types it consumes and produces.
 */
export type PlanetSchematic = LocalizedRecord<PlanetSchematicsRecord>;

/** A planetary-industry schematic. */
export const usePlanetSchematic = (schematicId?: number) =>
  useSdeRecord("planetSchematics", schematicId);

/** Several schematics at once, keyed by schematic id. See `useSdeRecords`. */
export const usePlanetSchematics = (schematicIds: readonly number[]) =>
  useSdeRecords("planetSchematics", schematicIds);
