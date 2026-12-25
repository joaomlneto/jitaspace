import pLimit from "p-limit";

import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { excludeObjectKeys, updateTable } from "../../../utils";

export interface ScrapeDogmaEffectCategoriesEventPayload {
  data: Record<string, never>;
}

export const scrapeHoboleaksDogmaEffectCategories = defineJob<
  ScrapeDogmaEffectCategoriesEventPayload["data"]
>({
  id: "scrape-hoboleaks-dogma-effect-categories",
  fills: "DogmaEffectCategory",
  name: "Scrape Dogma Effect Categories",
  trigger: { type: "event" },
  concurrencyLimit: 1,
  handler: async () => {
    const stepStartTime = performance.now();

    // Get all Dogma Effect Categories in Hoboleaks
    const dogmaEffectCategories = await fetch(
      "https://sde.hoboleaks.space/tq/dogmaeffectcategories.json",
    ).then((res) => res.json() as Promise<Record<number, string>>);

    const dogmaEffectCategoryIds = Object.keys(dogmaEffectCategories).map(
      Number,
    );

    const limit = pLimit(20);

    const dogmaEffectCategoryChanges = await updateTable({
      fetchLocalEntries: async () =>
        prisma.dogmaEffectCategory
          .findMany({
            where: {
              effectCategoryId: {
                in: dogmaEffectCategoryIds,
              },
            },
          })
          .then((entries) =>
            entries.map((entry) =>
              excludeObjectKeys(entry, [
                "updatedAt",
                "createdAt",
                // Ours, written by scripts/describe-dogma-effect-categories.ts:
                // Hoboleaks has no such fields, so diffing them would mark
                // every category as modified on every run.
                "customName",
                "customDescription",
              ]),
            ),
          ),
      fetchRemoteEntries: () =>
        Promise.resolve(
          Object.entries(dogmaEffectCategories).map(
            ([effectCategoryId, name]) => ({
              effectCategoryId: Number(effectCategoryId),
              name,
              isDeleted: false,
            }),
          ),
        ),
      batchCreate: (entries) =>
        limit(() =>
          prisma.dogmaEffectCategory.createMany({
            data: entries,
          }),
        ),
      batchDelete: (entries) =>
        prisma.dogmaEffectCategory.updateMany({
          data: {
            isDeleted: true,
          },
          where: {
            effectCategoryId: {
              in: entries.map((entry) => entry.effectCategoryId),
            },
          },
        }),
      batchUpdate: (entries) =>
        Promise.all(
          entries.map((entry) =>
            limit(async () =>
              prisma.dogmaEffectCategory.update({
                data: entry,
                where: { effectCategoryId: entry.effectCategoryId },
              }),
            ),
          ),
        ),
      idAccessor: (e) => e.effectCategoryId,
    });

    return {
      stats: {
        dogmaEffectCategoryChanges,
      },
      elapsed: performance.now() - stepStartTime,
    };
  },
});
