/**
 * Writes plain-language descriptions of type lists into
 * `TypeList.customDescription`. CCP ships most lists with only an internal
 * name, such as `FleetEvaluationIsFleetShip`. Claude writes the text
 * from each list's rules, members and uses; the list's page shows it, labelled
 * AI-generated.
 *
 *   pnpm --filter @jitaspace/background-jobs describe-type-lists <command>
 *
 * Commands (count, payload, sample, submit, collect, write) are documented in
 * scripts/lib/describeWithClaude.ts. The rules a description follows are in
 * utils/typeListDescriptions.ts; the main one is that it says what the list is
 * for before it says what is in it.
 */
import type {
  TypeListCatalogue,
  TypeListInput,
  TypeListUses,
} from "../utils/typeListDescriptions";
import type { Describer } from "./lib/describeWithClaude";
import { prisma } from "../db";
import {
  buildTypeListInput,
  checkTypeListDescription,
  dungeonIdsInName,
  TYPE_LIST_SYSTEM_PROMPT,
} from "../utils/typeListDescriptions";
import { runDescriber } from "./lib/describeWithClaude";

async function readCatalogue(): Promise<TypeListCatalogue> {
  const [types, groups, categories, listNames, typeRules] = await Promise.all([
    prisma.type.findMany({
      where: { isDeleted: false },
      select: {
        typeId: true,
        name: true,
        groupId: true,
        published: true,
        metaGroup: { select: { name: true } },
        faction: { select: { name: true } },
      },
      orderBy: { typeId: "asc" },
    }),
    prisma.group.findMany({
      select: { groupId: true, name: true, categoryId: true },
    }),
    prisma.category.findMany({ select: { categoryId: true, name: true } }),
    prisma.typeList.findMany({
      where: { isDeleted: false },
      select: { typeListId: true, name: true },
      orderBy: { typeListId: "asc" },
    }),
    prisma.typeListEntry.findMany({
      where: { isDeleted: false, included: true, refType: "type" },
      select: { refId: true },
      distinct: ["refId"],
    }),
  ]);
  const described = await prisma.type.findMany({
    where: { typeId: { in: typeRules.map((rule) => rule.refId) } },
    select: { typeId: true, description: true },
  });
  return {
    types: types.map(({ metaGroup, faction, ...type }) => ({
      ...type,
      metaGroup: metaGroup?.name ?? null,
      faction: faction?.name ?? null,
    })),
    groups: new Map(groups.map((g) => [g.groupId, g])),
    categories: new Map(categories.map((c) => [c.categoryId, c.name])),
    typeDescriptions: new Map(described.map((t) => [t.typeId, t.description])),
    listNames,
  };
}

const live = { where: { isDeleted: false } };
const typeRef = { select: { typeId: true, name: true } };
const toRef = ({ type }: { type: { typeId: number; name: string } }) => ({
  id: type.typeId,
  name: type.name,
});

async function loadInputs(typeListIds: number[]): Promise<TypeListInput[]> {
  const [catalogue, lists] = await Promise.all([
    readCatalogue(),
    prisma.typeList.findMany({
      where: { typeListId: { in: typeListIds } },
      select: {
        typeListId: true,
        name: true,
        displayName: true,
        displayDescription: true,
        entries: {
          ...live,
          select: { included: true, refType: true, refId: true },
          orderBy: [{ refType: "asc" }, { refId: "asc" }],
        },
        dungeonAllowedShips: {
          ...live,
          select: {
            dungeon: {
              select: {
                dungeonId: true,
                name: true,
                archetype: { select: { title: true } },
                faction: { select: { name: true } },
              },
            },
          },
        },
        linkWithShips: { ...live, select: { type: typeRef } },
        proximityTraps: { ...live, select: { type: typeRef } },
        systemWideEffects: { ...live, select: { type: typeRef } },
        industryAssemblyLineTypeLists: {
          ...live,
          select: {
            assemblyLine: {
              select: { industryAssemblyLineId: true, name: true },
            },
          },
        },
      },
      orderBy: { typeListId: "asc" },
    }),
  ]);
  const missions = await prisma.mission.findMany({
    where: {
      isDeleted: false,
      killDungeonId: { in: lists.flatMap((l) => dungeonIdsInName(l.name)) },
    },
    select: { missionId: true, name: true, killDungeonId: true },
    orderBy: { missionId: "asc" },
  });

  return lists.map(({ entries, ...list }) => {
    const namedDungeons = new Set(dungeonIdsInName(list.name));
    const uses: TypeListUses = {
      allowedShipsInDungeons: list.dungeonAllowedShips.map(({ dungeon }) => ({
        id: dungeon.dungeonId,
        name: dungeon.name,
        archetype: dungeon.archetype.title,
        faction: dungeon.faction?.name ?? null,
      })),
      allowedShipsInMissions: missions
        .filter(
          (m) => m.killDungeonId !== null && namedDungeons.has(m.killDungeonId),
        )
        .map((m) => ({ id: m.missionId, name: m.name })),
      itemsThatLinkOnlyWithTheseShips: list.linkWithShips.map(toRef),
      trapsTriggeredByTheseTypes: list.proximityTraps.map(toRef),
      systemEffectsWithAnExtraBuff: list.systemWideEffects.map(toRef),
      assemblyLinesWithSpecialRates: list.industryAssemblyLineTypeLists.map(
        ({ assemblyLine }) => ({
          id: assemblyLine.industryAssemblyLineId,
          name: assemblyLine.name,
        }),
      ),
    };
    return buildTypeListInput({ ...list, rules: entries }, uses, catalogue);
  });
}

async function candidateIds(includeDescribed: boolean): Promise<number[]> {
  const rows = await prisma.typeList.findMany({
    where: {
      isDeleted: false,
      ...(includeDescribed ? {} : { customDescription: null }),
    },
    select: { typeListId: true },
    orderBy: { typeListId: "asc" },
  });
  return rows.map((r) => r.typeListId);
}

const describer: Describer<TypeListInput> = {
  noun: "type-list",
  table: "TypeList",
  idColumn: "typeListId",
  // In a blind comparison on 20 lists, high effort made fewer mistakes.
  model: "claude-opus-5-6",
  effort: "high",
  systemPrompt: TYPE_LIST_SYSTEM_PROMPT,
  idOf: (input) => input.typeListId,
  userContent: (input) => input,
  check: checkTypeListDescription,
  loadInputs,
  candidateIds,
};

await runDescriber(describer, process.argv.slice(2));
