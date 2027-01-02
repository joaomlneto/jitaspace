import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import {
  ingestSdeCompositeTable,
  ingestSdeTable,
  loadSdeFiles,
} from "../../../helpers";
import {
  changedTypeListIds,
  toTypeListEntryRows,
  toTypeListRow,
} from "./typeListTransforms";

export interface IngestSdeTypeListsEventPayload {
  data: Record<string, never>;
}

/**
 * typeLists.yaml feeds TypeList (the named list) and TypeListEntry (its
 * include/exclude membership rules). `refId` is polymorphic (type/group/category
 * per `refType`) so it has no foreign key and is stored as-is.
 *
 * A list whose texts or rules changed loses its `customDescription`, which was
 * written from the old ones; `describe-type-lists` writes a new one for every
 * list without. It is cleared before the new data is stored, so a run that
 * fails in between still finds the change when it is retried.
 */
export const ingestSdeTypeLists = defineJob<
  IngestSdeTypeListsEventPayload["data"]
>({
  id: "ingest-sde-type-lists",
  fills: "TypeList",
  name: "Ingest SDE Type Lists",
  description:
    "Download the SDE and ingest typeLists.yaml into the TypeList and TypeListEntry tables.",
  trigger: { type: "event" },
  singleton: true,
  maxDurationSeconds: 1800,
  handler: async () => {
    const start = performance.now();
    const files = await loadSdeFiles(["typeLists.yaml"]);
    const data = files["typeLists.yaml"];

    const described = await prisma.typeList.findMany({
      where: { customDescription: { not: null } },
      select: {
        typeListId: true,
        name: true,
        displayName: true,
        displayDescription: true,
        entries: {
          where: { isDeleted: false },
          select: { included: true, refType: true, refId: true },
        },
      },
    });
    const outdated = changedTypeListIds(described, data);
    if (outdated.length > 0) {
      await prisma.typeList.updateMany({
        where: { typeListId: { in: outdated } },
        data: { customDescription: null },
      });
    }

    const typeLists = await ingestSdeTable({
      filename: "typeLists.yaml",
      idField: "typeListId",
      delegate: prisma.typeList,
      records: data,
      toRow: toTypeListRow,
    });

    const entries = Object.entries(data).flatMap(([key, record]) =>
      toTypeListEntryRows(record as Record<string, unknown>, Number(key)),
    );

    const scopeIds = Object.keys(data).map(Number);

    const typeListEntries = await ingestSdeCompositeTable({
      delegate: prisma.typeListEntry,
      rows: entries,
      keyFields: ["typeListId", "included", "refType", "refId"],
      scopeField: "typeListId",
      scopeIds,
    });

    return {
      stats: { typeLists, typeListEntries },
      outdatedDescriptions: outdated,
      elapsed: performance.now() - start,
    };
  },
});
