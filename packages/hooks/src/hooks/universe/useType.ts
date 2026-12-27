"use client";

import type {
  LocalizedRecord,
  TypeDogmaRecord,
  TypesRecord,
} from "@jitaspace/sde-client";

import type { SdeHookOptions } from "../useSde";
import { useSdeRecord } from "../useSde";

export type Type = LocalizedRecord<TypesRecord>;
export type TypeDogma = TypeDogmaRecord;

/** An item type from the SDE. Pass `undefined` while the id is unknown. */
export const useType = (typeId: number | undefined, options?: SdeHookOptions) =>
  useSdeRecord("types", typeId, options);

/**
 * A type's dogma attributes and effects. A type with none has no record, which
 * reads as an error (404) rather than as empty lists.
 */
export const useTypeDogma = (
  typeId: number | undefined,
  options?: SdeHookOptions,
) => useSdeRecord("typeDogma", typeId, options);
