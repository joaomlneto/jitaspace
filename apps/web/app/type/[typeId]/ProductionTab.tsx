"use client";

import type { ReactNode } from "react";
import { useMemo } from "react";
import {
  Anchor,
  Badge,
  Group,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from "@mantine/core";

import type { DataTableColumn } from "@jitaspace/datatable";
import { TypeAvatar } from "@jitaspace/eve-components";
import {
  CategoryManufactureBlueprintIcon,
  WindowCompressionIcon,
  WindowIndustryIcon,
  WindowMutationIcon,
  WindowPlanetaryCommoditiesIcon,
  WindowPlanetsIcon,
  WindowReactionsIcon,
  WindowReprocessIcon,
  WindowResearchIcon,
} from "@jitaspace/eve-icons";

import type {
  BlueprintActivity,
  BlueprintActivityKind,
  Invention,
  ItemAmount,
  ProductionMethod,
  ProductionRecipe,
  ReprocessingSource,
  RequiredSkill,
  TypeProduction,
} from "~/lib/production";
import { TypeAnchor } from "~/components/Anchor";
import { DataTable } from "~/components/DataTable";
import { SectionHeading } from "~/components/EntityPage";
import { HoverPrefetchLink } from "~/components/Link";
import { formatCycleTime } from "~/components/ProductionDiagram";
import { METHOD_LABELS } from "~/lib/production";
import { ProductionChain } from "./ProductionChain";

type Names = TypeProduction["names"];

const nameOf = (names: Names, typeId: number) => names[typeId] ?? `#${typeId}`;
const formatAmount = (value: number) => value.toLocaleString("en-US");
const formatChance = (probability: number) =>
  `${(probability * 100).toLocaleString("en-US", { maximumFractionDigits: 1 })}%`;

const METHOD_ICONS: Record<ProductionMethod, typeof WindowIndustryIcon> = {
  manufacturing: WindowIndustryIcon,
  reaction: WindowReactionsIcon,
  planetary: WindowPlanetaryCommoditiesIcon,
};

function ItemLink({
  typeId,
  names,
  quantity,
  children,
}: Readonly<{
  typeId: number;
  names: Names;
  quantity?: number;
  children?: ReactNode;
}>) {
  return (
    <Group gap={8} wrap="nowrap">
      <TypeAvatar typeId={typeId} size={24} alt="" />
      <Text size="sm" component="div">
        {quantity !== undefined && `${formatAmount(quantity)} × `}
        <TypeAnchor typeId={typeId} size="sm">
          {nameOf(names, typeId)}
        </TypeAnchor>
        {children}
      </Text>
    </Group>
  );
}

function ItemGrid({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <SimpleGrid cols={{ base: 1, xs: 2, md: 3 }} spacing="xs">
      {children}
    </SimpleGrid>
  );
}

/** A labelled part of a card; nothing at all when it has no content. */
function Part({
  label,
  children,
}: Readonly<{ label: string; children: ReactNode }>) {
  return (
    <Stack gap={6}>
      <Text size="xs" fw={600} c="dimmed">
        {label}
      </Text>
      {children}
    </Stack>
  );
}

function Materials({
  materials,
  names,
}: Readonly<{ materials: readonly ItemAmount[]; names: Names }>) {
  if (materials.length === 0) return null;
  return (
    <Part label="Materials">
      <ItemGrid>
        {materials.map(({ typeId, quantity }) => (
          <ItemLink
            key={typeId}
            typeId={typeId}
            quantity={quantity}
            names={names}
          />
        ))}
      </ItemGrid>
    </Part>
  );
}

function Skills({
  skills,
  names,
}: Readonly<{ skills: readonly RequiredSkill[]; names: Names }>) {
  if (skills.length === 0) return null;
  return (
    <Part label="Skills needed">
      <Group gap="xs">
        {skills.map(({ typeId, level }) => (
          <Badge
            key={typeId}
            variant="light"
            color="gray"
            tt="none"
            component="div"
          >
            <TypeAnchor typeId={typeId} size="xs">
              {nameOf(names, typeId)}
            </TypeAnchor>{" "}
            {level}
          </Badge>
        ))}
      </Group>
    </Part>
  );
}

function RecipeCard({
  typeId,
  recipe,
  names,
}: Readonly<{ typeId: number; recipe: ProductionRecipe; names: Names }>) {
  return (
    <Paper withBorder radius="md" p="md">
      <Stack>
        <Group justify="space-between">
          <Text size="sm">
            Makes{" "}
            <Text span fw={600} inherit>
              {formatAmount(recipe.quantity)}
            </Text>{" "}
            in {formatCycleTime(recipe.time)}
          </Text>
          {recipe.blueprintTypeId === null ? (
            <Anchor
              component={HoverPrefetchLink}
              href={`/planetary-interaction/schematics?item=${typeId}`}
              size="sm"
            >
              See it among all schematics
            </Anchor>
          ) : (
            <ItemLink typeId={recipe.blueprintTypeId} names={names} />
          )}
        </Group>
        <Materials materials={recipe.inputs} names={names} />
        <Skills skills={recipe.skills} names={names} />
        {recipe.method === "manufacturing" && (
          <Text size="xs" c="dimmed">
            For a blueprint with no material or time research, before any
            structure, rig or skill bonus.
          </Text>
        )}
      </Stack>
    </Paper>
  );
}

function InventionCard({
  invention,
  names,
}: Readonly<{ invention: Invention; names: Names }>) {
  const { sourceTypeId, runs, probability, time } = invention;
  return (
    <Paper withBorder radius="md" p="md">
      <Stack>
        <Group justify="space-between">
          <ItemLink typeId={sourceTypeId} names={names} />
          <Text size="sm">
            {probability !== null &&
              `${formatChance(probability)} base chance of `}
            a {runs}-run copy in {formatCycleTime(time)}
          </Text>
        </Group>
        <Materials materials={invention.materials} names={names} />
        <Skills skills={invention.skills} names={names} />
      </Stack>
    </Paper>
  );
}

/** In the order they are shown: what a blueprint is for, then its upkeep. */
const ACTIVITY_LABELS: Record<BlueprintActivityKind, string> = {
  manufacturing: "Manufacturing",
  reaction: "Reaction",
  invention: "Invention",
  copying: "Copying",
  research_material: "Material efficiency research",
  research_time: "Time efficiency research",
};
const ACTIVITY_ORDER = Object.keys(ACTIVITY_LABELS);

/** What an activity's time is the time of. */
const activityTimeUnit = (kind: BlueprintActivityKind) =>
  kind === "research_material" || kind === "research_time"
    ? "for the first level"
    : "per run";

function ActivityCard({
  activity,
  names,
}: Readonly<{ activity: BlueprintActivity; names: Names }>) {
  const { kind, time, materials, products, skills } = activity;
  return (
    <Paper withBorder radius="md" p="md">
      <Stack>
        <Group justify="space-between">
          <Title order={3} size="h5">
            {ACTIVITY_LABELS[kind]}
          </Title>
          <Text size="sm" c="dimmed">
            {formatCycleTime(time)} {activityTimeUnit(kind)}
          </Text>
        </Group>
        {products.length > 0 && (
          <Part label={products.length > 1 ? "Makes one of" : "Makes"}>
            <ItemGrid>
              {products.map(({ typeId, quantity, probability }) => (
                <ItemLink
                  key={typeId}
                  typeId={typeId}
                  names={names}
                  quantity={kind === "invention" ? undefined : quantity}
                >
                  {kind === "invention" && (
                    <Text size="xs" c="dimmed">
                      {quantity}-run copy
                      {probability !== null &&
                        `, ${formatChance(probability)} base chance`}
                    </Text>
                  )}
                </ItemLink>
              ))}
            </ItemGrid>
          </Part>
        )}
        <Materials materials={materials} names={names} />
        <Skills skills={skills} names={names} />
      </Stack>
    </Paper>
  );
}

type ReprocessingRow = ReprocessingSource & { name: string };

const perCubicMetre = ({
  quantity,
  portionSize,
  volume,
}: ReprocessingSource) => (volume ? quantity / (portionSize * volume) : null);

const REPROCESSING_COLUMNS: DataTableColumn<ReprocessingRow>[] = [
  {
    id: "source",
    header: "Source",
    accessor: (row) => row.name,
    sortable: true,
    cell: (row) => (
      <Group gap={8} wrap="nowrap">
        <TypeAvatar typeId={row.typeId} size={24} alt="" />
        <TypeAnchor typeId={row.typeId} size="sm">
          {row.name}
        </TypeAnchor>
      </Group>
    ),
  },
  {
    id: "group",
    header: "Group",
    accessor: (row) => row.groupName,
    sortable: true,
    filter: { type: "multi-select" },
  },
  {
    id: "yield",
    header: "Yield per batch",
    accessor: (row) => row.quantity,
    sortable: true,
    align: "right",
    cell: (row) =>
      `${formatAmount(row.quantity)} from ${formatAmount(row.portionSize)}`,
  },
  {
    id: "perCubicMetre",
    header: "Yield per m³",
    accessor: (row) => perCubicMetre(row),
    sortable: true,
    align: "right",
    cell: (row) => {
      const amount = perCubicMetre(row);
      if (amount === null) return "—";
      // Some moon materials yield a few thousandths, which must not read as 0.
      return amount.toLocaleString(
        "en-US",
        amount < 1
          ? { maximumSignificantDigits: 2 }
          : { maximumFractionDigits: 2 },
      );
    },
  },
];

function ReprocessingTable({
  sources,
  names,
}: Readonly<{ sources: ReprocessingSource[]; names: Names }>) {
  const rows = useMemo(
    () =>
      sources.map((source) => ({
        ...source,
        name: nameOf(names, source.typeId),
      })),
    [sources, names],
  );
  const many = rows.length > 10;
  return (
    <DataTable
      data={rows}
      columns={REPROCESSING_COLUMNS}
      rowId={(row) => row.typeId}
      withGlobalFilter={many}
      withPagination={many}
      defaultPageSize={10}
      initialSort={{ columnId: "perCubicMetre", direction: "desc" }}
      verticalSpacing="xs"
      highlightOnHover
      striped
    />
  );
}

function Section({
  icon: Icon,
  title,
  note,
  children,
}: Readonly<{
  icon: typeof WindowIndustryIcon;
  title: string;
  note?: ReactNode;
  children: ReactNode;
}>) {
  return (
    <Stack gap="sm">
      <SectionHeading icon={<Icon size={18} alt="" />}>{title}</SectionHeading>
      {note && (
        <Text size="sm" c="dimmed">
          {note}
        </Text>
      )}
      {children}
    </Stack>
  );
}

function ItemList({
  typeIds,
  names,
}: Readonly<{ typeIds: readonly number[]; names: Names }>) {
  return (
    <ItemGrid>
      {[...typeIds]
        .sort((a, b) => nameOf(names, a).localeCompare(nameOf(names, b), "en"))
        .map((typeId) => (
          <ItemLink key={typeId} typeId={typeId} names={names} />
        ))}
    </ItemGrid>
  );
}

/**
 * The type page's Production tab: every way the game data says the item comes
 * about, and, for a blueprint, what it can be used for.
 */
export function ProductionTab({
  typeId,
  production,
}: Readonly<{ typeId: number; production: TypeProduction }>) {
  const { recipes, activities, inventions, mutation, names } = production;
  const recipe = recipes[typeId];
  // The Silo is its own only material, and the Apotheosis needs none: a chart
  // of one box says nothing.
  const hasChain = recipe?.inputs.some((input) => input.typeId !== typeId);

  return (
    <Stack gap="xl">
      {recipe && (
        <Section
          icon={METHOD_ICONS[recipe.method]}
          title={METHOD_LABELS[recipe.method]}
        >
          <RecipeCard typeId={typeId} recipe={recipe} names={names} />
        </Section>
      )}

      {hasChain && (
        <Section icon={WindowIndustryIcon} title="Production chain">
          <ProductionChain typeId={typeId} production={production} />
        </Section>
      )}

      {activities.length > 0 && (
        <Section
          icon={CategoryManufactureBlueprintIcon}
          title="What it is used for"
        >
          {[...activities]
            .sort(
              (a, b) =>
                ACTIVITY_ORDER.indexOf(a.kind) - ACTIVITY_ORDER.indexOf(b.kind),
            )
            .map((activity) => (
              <ActivityCard
                key={activity.kind}
                activity={activity}
                names={names}
              />
            ))}
        </Section>
      )}

      {inventions.length > 0 && (
        <Section
          icon={WindowResearchIcon}
          title={recipe ? "Inventing the blueprint" : "Invented from"}
          note={
            inventions.length > 1
              ? "Any one of these works; each has its own odds."
              : undefined
          }
        >
          {inventions.map((invention) => (
            <InventionCard
              key={invention.sourceTypeId}
              invention={invention}
              names={names}
            />
          ))}
        </Section>
      )}

      {production.planets.length > 0 && (
        <Section icon={WindowPlanetsIcon} title="Extracted on these planets">
          <ItemGrid>
            {production.planets.map((planet) => (
              <ItemLink
                key={planet.typeId}
                typeId={planet.typeId}
                names={{ [planet.typeId]: planet.name }}
              />
            ))}
          </ItemGrid>
          <Anchor
            component={HoverPrefetchLink}
            href={`/planetary-interaction/schematics?item=${typeId}`}
            size="sm"
          >
            See what it is refined into
          </Anchor>
        </Section>
      )}

      {production.reprocessedFrom.length > 0 && (
        <Section
          icon={WindowReprocessIcon}
          title="Reprocessed from"
          note="At a perfect yield; your skills, the structure and its rigs decide how much of it you get. Compressed ores yield the same as the ore they are made from."
        >
          <ReprocessingTable
            sources={production.reprocessedFrom}
            names={names}
          />
        </Section>
      )}

      {production.compressedFrom.length > 0 && (
        <Section icon={WindowCompressionIcon} title="Compressed from">
          <ItemList typeIds={production.compressedFrom} names={names} />
        </Section>
      )}

      {mutation && (
        <Section
          icon={WindowMutationIcon}
          title="Mutated from"
          note="Using one of the mutaplasmids on one of the items makes this one, with its attributes rolled at random."
        >
          <Part label="Mutaplasmids">
            <ItemList typeIds={mutation.mutaplasmids} names={names} />
          </Part>
          <Part label="Items">
            <ItemList typeIds={mutation.sources} names={names} />
          </Part>
        </Section>
      )}
    </Stack>
  );
}
