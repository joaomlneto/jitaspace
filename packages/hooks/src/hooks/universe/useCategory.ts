"use client";

import type { CategoriesRecord, LocalizedRecord } from "@jitaspace/sde-client";

import type { SdeHookOptions } from "../useSde";
import { useSdeRecord } from "../useSde";

export type Category = LocalizedRecord<CategoriesRecord>;

/**
 * An item category from the SDE.
 *
 * Category ids start at 0, like group ids — see `useGroup`. Pass `undefined`,
 * not a `?? 0` placeholder, while the id is still unknown.
 */
export const useCategory = (
  categoryId: number | undefined,
  options?: SdeHookOptions,
) => useSdeRecord("categories", categoryId, options);
