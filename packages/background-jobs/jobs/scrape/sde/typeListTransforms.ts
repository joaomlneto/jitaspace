import type { Prisma } from "../../../db";
import { enString, plainString } from "../../../helpers/sdeFields";

/**
 * Pure transforms for typeLists.yaml. Type-only `Prisma` import, so this module
 * pulls in no database or env (see ./missionTransforms for the same pattern).
 */

type TypeListEntryRow = Prisma.TypeListEntryCreateManyInput;

/**
 * The six include/exclude arrays in typeLists.yaml, mapped onto the polymorphic
 * TypeListEntry table (`included` + `refType` discriminators).
 */
const ENTRY_RULES: {
  field: string;
  included: boolean;
  refType: TypeListEntryRow["refType"];
}[] = [
  { field: "includedTypeIDs", included: true, refType: "type" },
  { field: "includedGroupIDs", included: true, refType: "group" },
  { field: "includedCategoryIDs", included: true, refType: "category" },
  { field: "excludedTypeIDs", included: false, refType: "type" },
  { field: "excludedGroupIDs", included: false, refType: "group" },
  { field: "excludedCategoryIDs", included: false, refType: "category" },
];

export const toTypeListRow = (
  record: Record<string, unknown>,
  typeListId: number,
) => ({
  typeListId,
  name: plainString(record.name) ?? "",
  displayName: enString(record.displayName),
  displayDescription: enString(record.displayDescription),
  isDeleted: false,
});

export function toTypeListEntryRows(
  record: Record<string, unknown>,
  typeListId: number,
): TypeListEntryRow[] {
  return ENTRY_RULES.flatMap(({ field, included, refType }) => {
    const ids = record[field];
    if (!Array.isArray(ids)) return [];
    return (ids as number[]).map((refId) => ({
      typeListId,
      included,
      refType,
      refId,
      isDeleted: false,
    }));
  });
}

/** A list as the database holds it, with the entries that are not deleted. */
export interface StoredTypeList {
  typeListId: number;
  name: string;
  displayName: string | null;
  displayDescription: string | null;
  entries: { included: boolean; refType: string; refId: number }[];
}

/** What a list says and matches; the order and repeats of its rules don't count. */
const signature = (
  list: Omit<StoredTypeList, "typeListId" | "entries">,
  entries: StoredTypeList["entries"],
) =>
  JSON.stringify([
    list.name,
    list.displayName,
    list.displayDescription,
    [
      ...new Set(entries.map((e) => `${e.included}:${e.refType}:${e.refId}`)),
    ].sort((a, b) => a.localeCompare(b)),
  ]);

/** The stored lists whose texts or rules the SDE's records change. */
export function changedTypeListIds(
  stored: StoredTypeList[],
  records: Record<string, unknown>,
): number[] {
  return stored
    .filter((list) => {
      const record = records[list.typeListId] as
        | Record<string, unknown>
        | undefined;
      // A list the SDE no longer has keeps its row, so it has not changed.
      if (!record) return false;
      return (
        signature(list, list.entries) !==
        signature(
          toTypeListRow(record, list.typeListId),
          toTypeListEntryRows(record, list.typeListId),
        )
      );
    })
    .map((list) => list.typeListId);
}
