"use client";

import type { GroupsRecord, LocalizedRecord } from "@jitaspace/sde-client";

import type { SdeHookOptions } from "../useSde";
import { useSdeRecord } from "../useSde";

export type Group = LocalizedRecord<GroupsRecord>;

/**
 * An item group from the SDE.
 *
 * Unlike almost every other id, group ids start at 0: group 0 is "#System", a
 * real group the site links to and lists in its sitemap. So pass `undefined`,
 * not a `?? 0` placeholder, while the id is still unknown, or you will fetch
 * and render "#System".
 */
export const useGroup = (
  groupId: number | undefined,
  options?: SdeHookOptions,
) => useSdeRecord("groups", groupId, options);
