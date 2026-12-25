import { NuqsAdapter } from "nuqs/adapters/react";

import type { SkillCatalogEntry } from "~/components/Skills/skills";
import { prisma } from "~/lib/db";
import { pageMetadata } from "~/lib/metadata";
import { cacheSdeRead } from "~/lib/sdeCache";
import {
  CHARACTER_ATTRIBUTE_BY_DOGMA_ID,
  PRIMARY_ATTRIBUTE_ID,
  SECONDARY_ATTRIBUTE_ID,
  SKILL_TIME_CONSTANT_ID,
} from "~/lib/skillTraining";
import SkillsPage from "./page.client";

const SKILLS_CATEGORY_ID = 16;

export const metadata = pageMetadata({
  title: "Skills",
  description:
    "See your EVE Online characters' trained skills, skill points and skill queue in the browser.",
  path: "/skills",
  badge: "Skills",
});

async function readSkillCatalog(): Promise<SkillCatalogEntry[]> {
  "use cache";
  cacheSdeRead();
  // Deliberately uncaught. A catch here — inside the `"use cache"` scope —
  // would make `notFound()` a *successful* render that Next stores and serves
  // for the whole `cacheLife` window. Throwing writes nothing to the cache, so
  // the route recovers as soon as the database does. See CLAUDE.md → "Never
  // catch a database error inside a `"use cache"` scope".
  const groups = await prisma.group.findMany({
    select: {
      groupId: true,
      name: true,
      published: true,
      types: {
        select: {
          typeId: true,
          name: true,
          published: true,
          attributes: {
            select: { attributeId: true, value: true },
            where: {
              attributeId: {
                in: [
                  PRIMARY_ATTRIBUTE_ID,
                  SECONDARY_ATTRIBUTE_ID,
                  SKILL_TIME_CONSTANT_ID,
                ],
              },
              isDeleted: false,
            },
          },
        },
        where: { isDeleted: false },
      },
    },
    where: { categoryId: SKILLS_CATEGORY_ID, isDeleted: false },
  });

  return groups.flatMap((group) =>
    group.types.map((type) => {
      const values = new Map(
        type.attributes.map(({ attributeId, value }) => [attributeId, value]),
      );
      const trainingAttribute = (attributeId: number) =>
        CHARACTER_ATTRIBUTE_BY_DOGMA_ID.get(values.get(attributeId) ?? 0) ??
        null;
      return {
        typeId: type.typeId,
        name: type.name,
        published: type.published && group.published,
        groupId: group.groupId,
        groupName: group.name,
        rank: values.get(SKILL_TIME_CONSTANT_ID) ?? null,
        primaryAttribute: trainingAttribute(PRIMARY_ATTRIBUTE_ID),
        secondaryAttribute: trainingAttribute(SECONDARY_ATTRIBUTE_ID),
      };
    }),
  );
}

export default async function Page() {
  const catalog = await readSkillCatalog();
  // The React adapter rather than the app-wide Next one, so the tab and
  // filters do not drop the page out of its static HTML (see
  // apps/web/CLAUDE.md, nuqs).
  return (
    <NuqsAdapter>
      <SkillsPage catalog={catalog} />
    </NuqsAdapter>
  );
}
