"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Anchor,
  Badge,
  Button,
  Container,
  Group,
  Image,
  Paper,
  SimpleGrid,
  Stack,
  Table,
  Tabs,
  Text,
  Title,
  Tooltip,
} from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { parseAsStringLiteral, useQueryState } from "nuqs";

import { TypeName } from "@jitaspace/eve-components";
import {
  CategoryCombatIcon,
  CategoryIskIcon,
  CategoryPowerIcon,
  CategoryRiggingIcon,
  ContractsIcon,
  SystemArrowRotateLeftIcon,
  SystemBlockBanIcon,
  SystemDetailsViewIcon,
  SystemNumberIcon,
  SystemOpenWindowIcon,
  SystemTuneIcon,
  SystemVariationIcon,
  WindowCompareToolIcon,
  WindowIndustryIcon,
  WindowInfoIcon,
  WindowInsuranceIcon,
  WindowNoteIcon,
} from "@jitaspace/eve-icons";
import {
  useFuzzworkTypeMarketStats,
  useMarketPrices,
  useSelectedCharacter,
} from "@jitaspace/hooks";
import { sanitizeFormattedEveString } from "@jitaspace/tiptap-eve";
import { DogmaAttributeValue, EveIconAvatar, ISKAmount } from "@jitaspace/ui";

import type { TypeDogmaEffectMeta, TypeDogmaMeta, TypeSdeInfo } from "./types";
import type { ItemVariation } from "~/components/Compare/ItemVariations";
import type { InsurancePricePeriod } from "~/lib/insurance";
import type { NpcStats } from "~/lib/npcStats";
import type { TypeProduction } from "~/lib/production";
import type { TypeSynchronizer } from "~/lib/synchronizer";
import type { NamedTypeListMatch } from "~/lib/typeLists";
import { ContractHistoryTab } from "~/app/contracts/ContractHistoryTab";
import { OpenMarketWindowActionIcon } from "~/components/ActionIcon";
import {
  CategoryAnchor,
  DogmaAttributeAnchor,
  DogmaEffectAnchor,
  GroupAnchor,
  MarketGroupAnchor,
  TypeAnchor,
} from "~/components/Anchor";
import { TypeMarketBreadcrumbs } from "~/components/Breadcrumbs";
import { TypeInventoryBreadcrumbsDisplay } from "~/components/Breadcrumbs/TypeInventoryBreadcrumbsDisplay";
import { COMPARABLE_CATEGORY_IDS } from "~/components/Compare/catalog";
import { ItemVariations } from "~/components/Compare/ItemVariations";
import { EffectCategoryHeading } from "~/components/Dogma";
import {
  HeroCard,
  HeroStat,
  SectionHeading,
  StatCard,
} from "~/components/EntityPage";
import { MailMessageViewer } from "~/components/EveMail";
import { HoverPrefetchLink } from "~/components/Link";
import {
  DamageTypeLegend,
  NpcCombatStats,
  NpcEwarTable,
} from "~/components/NpcCombatStats";
import {
  DogmaAttributeName,
  DogmaEffectName,
  GroupName,
} from "~/components/Text";
import { TypeListMatchTable } from "~/components/TypeLists";
import { groupByEffectCategory } from "~/lib/dogmaEffectCategory";
import { DRONE_CATEGORY_ID } from "~/lib/npcStats";
import { emptyTypeProduction, hasProduction } from "~/lib/production";
import { emptyTypeSynchronizer, hasSynchronizer } from "~/lib/synchronizer";
import { isTypeListMember } from "~/lib/typeLists";
import { FetchedEntityHistory } from "../../history/EntityHistory";
import { InsuranceTab } from "./InsuranceTab";
import { ProductionTab } from "./ProductionTab";
import { SynchronizerTab } from "./SynchronizerTab";
import {
  DEFAULT_TYPE_PAGE_TAB,
  isTypePageTab,
  resolveTypePageTab,
  TYPE_PAGE_TABS,
} from "./tabs";

/** The Forge — the region containing Jita, EVE's main trade hub. */
const THE_FORGE_REGION_ID = 10000002;

/** Inventory category for ship hulls — used to gate ship-only external links. */
const SHIP_CATEGORY_ID = 6;

/** Image variations that look good rendered large (vs. small square icons). */
const LARGE_IMAGE_VARIATIONS = new Set(["render", "bp", "bpc"]);

interface UnitInfo {
  unitId: number;
  symbol?: string;
}

/** Minimal shapes for the loosely-typed market hooks. */
interface MarketAggregateStats {
  buy: { percentile: number };
  sell: { percentile: number };
}

interface MarketPriceEntry {
  average_price?: number;
  adjusted_price?: number;
}

const booleanBadge = (value: boolean) => (
  <Badge color={value ? "teal" : "red"} variant="light">
    {value ? "Yes" : "No"}
  </Badge>
);

/** Locale-format a number, keeping useful precision for small fractions. */
const formatNumber = (value: number): string => {
  if (value === 0) return "0";
  if (Number.isInteger(value)) return value.toLocaleString();
  const abs = Math.abs(value);
  let maximumFractionDigits = 2;
  if (abs < 1) maximumFractionDigits = 4;
  if (abs < 0.001) maximumFractionDigits = 6;
  return value.toLocaleString(undefined, { maximumFractionDigits });
};

/** Renders an attribute value, linking out for ID-reference units. */
function AttributeValue({
  value,
  unit,
}: Readonly<{
  value: number;
  unit?: UnitInfo;
}>) {
  switch (unit?.unitId) {
    // typeID
    case 116:
      return (
        <TypeAnchor typeId={value}>
          <TypeName span typeId={value} />
        </TypeAnchor>
      );
    // groupID
    case 115:
      return (
        <GroupAnchor groupId={value}>
          <GroupName groupId={value} />
        </GroupAnchor>
      );
    // attributeID
    case 119:
      return (
        <DogmaAttributeAnchor attributeId={value}>
          <DogmaAttributeName attributeId={value} />
        </DogmaAttributeAnchor>
      );
    default:
      return (
        <DogmaAttributeValue
          value={value}
          unitId={unit?.unitId}
          unitSymbol={unit?.symbol}
          ff="monospace"
          fw={600}
          c="eve.2"
        />
      );
  }
}

/**
 * An effect's name, linked to its page, with its description underneath: CCP's
 * own, else our AI-generated one, labelled as such.
 */
function TypeEffectCell({
  effectId,
  meta,
}: Readonly<{
  effectId: number;
  meta: TypeDogmaEffectMeta;
}>) {
  const { description } = meta;
  return (
    <Stack gap={2}>
      <DogmaEffectAnchor effectId={effectId}>
        {meta.name ?? <DogmaEffectName span effectId={effectId} />}
      </DogmaEffectAnchor>
      {description && (
        <Group gap={6} align="flex-start" wrap="nowrap">
          <Text component="div" size="xs" c="dimmed">
            <MailMessageViewer
              content={sanitizeFormattedEveString(description.text)}
            />
          </Text>
          {description.source === "ai" && (
            <Tooltip
              label="AI-generated from this effect's data, not written by CCP"
              withArrow
            >
              <Badge
                size="xs"
                variant="light"
                color="gray"
                style={{ flexShrink: 0, cursor: "help" }}
              >
                AI
              </Badge>
            </Tooltip>
          )}
        </Group>
      )}
    </Stack>
  );
}

export default function TypePage({
  type,
  dogmaMeta,
  variations = [],
  typeLists = [],
  npcStats = null,
  insurance = null,
  synchronizer = emptyTypeSynchronizer,
  production = emptyTypeProduction,
}: Readonly<{
  type: TypeSdeInfo;
  dogmaMeta: TypeDogmaMeta;
  variations?: ItemVariation[];
  typeLists?: NamedTypeListMatch[];
  /** An NPC's combat figures; null for anything else. */
  npcStats?: NpcStats | null;
  /** A ship's latest insurance prices; null for anything never insured. */
  insurance?: InsurancePricePeriod | null;
  /** A Synchronizer rig's scaling, or the rigs a module powers. */
  synchronizer?: TypeSynchronizer;
  /** How the item is made; for a blueprint, also what it makes. */
  production?: TypeProduction;
}>) {
  const { typeId, name, description, group, category, marketGroup } = type;
  const categoryId = category.id;
  const character = useSelectedCharacter();
  // Deep-link support: `/type/{typeId}/{tab}` redirects here with `?tab=` set.
  // The param was previously read once into <Tabs defaultValue>, so switching
  // tabs never updated the URL and you couldn't link to the tab you were on.
  // parseAsStringLiteral rejects unknown values, falling back to the default.
  const [activeTab, setActiveTab] = useQueryState(
    "tab",
    parseAsStringLiteral(TYPE_PAGE_TABS)
      .withDefault(DEFAULT_TYPE_PAGE_TAB)
      .withOptions({ history: "replace" }),
  );
  const { data: marketPrices } = useMarketPrices();
  const [regionId] = useState(THE_FORGE_REGION_ID);
  const { data: marketStats } = useFuzzworkTypeMarketStats(
    typeId,
    regionId,
  ) as { data: MarketAggregateStats | null };
  const marketPrice = marketPrices[typeId] as MarketPriceEntry | undefined;
  // Ships, modules and the like: comparable, and the items with variations.
  const isComparable = COMPARABLE_CATEGORY_IDS.includes(categoryId);
  // The item and at least one other version of it.
  const hasVariations = variations.length > 1;
  const memberTypeLists = useMemo(
    () => typeLists.filter(isTypeListMember),
    [typeLists],
  );
  const excludedTypeLists = useMemo(
    () => typeLists.filter((typeList) => !isTypeListMember(typeList)),
    [typeLists],
  );
  const showSynchronizer = hasSynchronizer(synchronizer);
  const showProduction = hasProduction(production);
  // Which of the conditional tabs this item renders.
  const selectedTab = resolveTypePageTab(activeTab, {
    "type-lists": typeLists.length > 0,
    combat: npcStats !== null,
    insurance: insurance !== null,
    synchronizer: showSynchronizer,
    production: showProduction,
  });

  // Determine the best image variation: prefer the 3D render (ships), then a
  // blueprint, otherwise fall back to the icon.
  const { data: imageVariations } = useQuery<string[]>({
    queryKey: ["evetech-type-image-variations", typeId],
    queryFn: () =>
      fetch(`https://images.evetech.net/types/${typeId}`).then((res) =>
        res.ok ? (res.json() as Promise<string[]>) : [],
      ),
    staleTime: Infinity,
  });

  const heroVariation = useMemo(() => {
    const variations = imageVariations ?? [];
    if (variations.includes("render")) return "render";
    if (variations.includes("bp")) return "bp";
    if (variations.includes("icon")) return "icon";
    return variations[0] ?? "icon";
  }, [imageVariations]);

  const isLargeImage = LARGE_IMAGE_VARIATIONS.has(heroVariation);

  const sortedDogmaAttributes = useMemo(
    () =>
      Object.entries(dogmaMeta.attributes)
        .map(([id, meta]) => ({ attributeId: Number(id), ...meta }))
        .sort((a, b) => a.attributeId - b.attributeId),
    [dogmaMeta.attributes],
  );

  const categorizedDogmaAttributes = useMemo(() => {
    const grouped = new Map<
      string,
      {
        categoryId?: number;
        categoryLabel: string;
        attributes: typeof sortedDogmaAttributes;
      }
    >();

    for (const attribute of sortedDogmaAttributes) {
      const { categoryId } = attribute;
      const key = categoryId === undefined ? "uncategorized" : `${categoryId}`;
      const categoryLabel =
        categoryId === undefined
          ? "Other"
          : (dogmaMeta.categoryNames[categoryId] ?? `Category ${categoryId}`);

      const existingGroup = grouped.get(key);
      if (existingGroup) {
        existingGroup.attributes.push(attribute);
      } else {
        grouped.set(key, {
          categoryId,
          categoryLabel,
          attributes: [attribute],
        });
      }
    }

    return Array.from(grouped.values()).sort((a, b) => {
      if (a.categoryId === undefined) return 1;
      if (b.categoryId === undefined) return -1;
      return a.categoryId - b.categoryId;
    });
  }, [dogmaMeta.categoryNames, sortedDogmaAttributes]);

  const sortedDogmaEffects = useMemo(
    () =>
      Object.entries(dogmaMeta.effects)
        .map(([id, meta]) => ({ effectId: Number(id), meta }))
        .sort((a, b) => a.effectId - b.effectId),
    [dogmaMeta.effects],
  );

  // By when they apply (Passive, Activated, Online, …), as the attributes are
  // grouped by attribute category; effects we have no row for come last.
  const groupedDogmaEffects = useMemo(
    () =>
      groupByEffectCategory(
        sortedDogmaEffects,
        (effect) => effect.meta.categoryId,
        dogmaMeta.effectCategories,
      ),
    [sortedDogmaEffects, dogmaMeta.effectCategories],
  );

  // Physical properties — only render the ones this type actually defines.
  const propertyItems = useMemo(() => {
    const items: { label: string; value: string }[] = [];
    const push = (label: string, value: number | null, unit?: string) => {
      if (value === null) return;
      items.push({
        label,
        value: unit ? `${formatNumber(value)} ${unit}` : formatNumber(value),
      });
    };
    push("Volume", type.volume, "m³");
    push("Packaged Volume", type.packagedVolume, "m³");
    push("Capacity", type.capacity, "m³");
    push("Mass", type.mass, "kg");
    push("Radius", type.radius, "m");
    push("Portion Size", type.portionSize);
    return items;
  }, [type]);

  const jitaSellPrice = marketStats?.sell.percentile;
  const heroPrice = jitaSellPrice ?? marketPrice?.average_price;

  const hasAttributes =
    sortedDogmaAttributes.length > 0 || sortedDogmaEffects.length > 0;
  const hasMarket =
    marketGroup !== null || marketPrice !== undefined || marketStats != null;

  return (
    <Container size="lg" py="md">
      <Stack gap="lg">
        {/* Hero */}
        <HeroCard
          artwork={
            <Image
              src={`https://images.evetech.net/types/${typeId}/${heroVariation}?size=${
                isLargeImage ? 512 : 128
              }`}
              alt={name}
              w={isLargeImage ? 150 : 72}
              h={isLargeImage ? 150 : 72}
              fit="contain"
            />
          }
        >
          <TypeInventoryBreadcrumbsDisplay
            groupId={group.id}
            groupName={group.name}
            categoryId={categoryId}
            categoryName={category.name}
            fz="sm"
          />
          <Group gap="sm" align="center">
            <Title order={1} size="h2">
              {name}
            </Title>
            {!type.published && (
              <Badge color="red" variant="light">
                Unpublished
              </Badge>
            )}
            {character && (
              <OpenMarketWindowActionIcon
                characterId={character.characterId}
                typeId={typeId}
              />
            )}
          </Group>

          <Group gap="xs" align="center">
            <GroupAnchor groupId={group.id}>{group.name}</GroupAnchor>
            <Text c="dimmed">·</Text>
            <CategoryAnchor categoryId={categoryId}>
              {category.name}
            </CategoryAnchor>
          </Group>

          <Group gap="xl">
            {type.volume !== null && (
              <HeroStat
                label="Volume"
                value={`${formatNumber(type.volume)} m³`}
              />
            )}
            {heroPrice !== undefined && (
              <HeroStat
                label={
                  jitaSellPrice === undefined ? "Average Price" : "Jita Sell"
                }
                value={<ISKAmount amount={heroPrice} />}
              />
            )}
          </Group>

          <Group gap="xs">
            {isComparable && (
              <Button
                component={HoverPrefetchLink}
                href={`/compare?types=${typeId}`}
                size="xs"
                variant="light"
                leftSection={<WindowCompareToolIcon size={14} alt="" />}
              >
                Compare
              </Button>
            )}
            <Button
              component={Link}
              href={`https://www.everef.net/type/${typeId}`}
              target="_blank"
              rel="noopener noreferrer"
              size="xs"
              leftSection={
                <SystemOpenWindowIcon size={14} color="currentColor" alt="" />
              }
            >
              EVE Ref
            </Button>
            <Button
              component={Link}
              href={`https://evetycoon.com/market/${typeId}`}
              target="_blank"
              rel="noopener noreferrer"
              size="xs"
              leftSection={
                <SystemOpenWindowIcon size={14} color="currentColor" alt="" />
              }
            >
              EVE Tycoon
            </Button>
            {categoryId === SHIP_CATEGORY_ID && (
              <Button
                component={Link}
                href={`https://eveworkbench.com/fits?ship=${typeId}`}
                target="_blank"
                rel="noopener noreferrer"
                size="xs"
                leftSection={
                  <SystemOpenWindowIcon size={14} color="currentColor" alt="" />
                }
              >
                EVE Workbench
              </Button>
            )}
          </Group>
        </HeroCard>

        <Tabs
          value={selectedTab}
          onChange={(value) => {
            if (isTypePageTab(value)) void setActiveTab(value);
          }}
          variant="outline"
          keepMounted={false}
        >
          <Tabs.List>
            <Tabs.Tab
              value="overview"
              leftSection={<WindowInfoIcon size={16} alt="" />}
            >
              Overview
            </Tabs.Tab>
            {npcStats && (
              <Tabs.Tab
                value="combat"
                leftSection={
                  <CategoryCombatIcon size={16} color="currentColor" alt="" />
                }
              >
                Combat
              </Tabs.Tab>
            )}
            {hasAttributes && (
              <Tabs.Tab
                value="attributes"
                leftSection={
                  <SystemTuneIcon size={16} color="currentColor" alt="" />
                }
              >
                Attributes
              </Tabs.Tab>
            )}
            {showSynchronizer && (
              <Tabs.Tab
                value="synchronizer"
                leftSection={
                  <CategoryRiggingIcon size={16} color="currentColor" alt="" />
                }
              >
                Synchronizer
              </Tabs.Tab>
            )}
            {showProduction && (
              <Tabs.Tab
                value="production"
                leftSection={<WindowIndustryIcon size={16} alt="" />}
              >
                Production
              </Tabs.Tab>
            )}
            {hasVariations && (
              <Tabs.Tab
                value="variations"
                leftSection={
                  <SystemVariationIcon size={16} color="currentColor" alt="" />
                }
              >
                Variations
              </Tabs.Tab>
            )}
            {hasMarket && (
              <Tabs.Tab
                value="market"
                leftSection={
                  <CategoryIskIcon size={16} color="currentColor" alt="" />
                }
              >
                Market
              </Tabs.Tab>
            )}
            {/* Every type, published or not: the tab says when it has none. */}
            <Tabs.Tab
              value="contracts"
              leftSection={<ContractsIcon size={16} alt="" />}
            >
              Contracts
            </Tabs.Tab>
            {insurance && (
              <Tabs.Tab
                value="insurance"
                leftSection={<WindowInsuranceIcon size={16} alt="" />}
              >
                Insurance
              </Tabs.Tab>
            )}
            {typeLists.length > 0 && (
              <Tabs.Tab
                value="type-lists"
                leftSection={
                  <SystemDetailsViewIcon
                    size={16}
                    color="currentColor"
                    alt=""
                  />
                }
              >
                Type Lists
              </Tabs.Tab>
            )}
            <Tabs.Tab
              value="history"
              leftSection={
                <SystemArrowRotateLeftIcon
                  size={16}
                  color="currentColor"
                  alt=""
                />
              }
            >
              History
            </Tabs.Tab>
          </Tabs.List>

          {/* Overview */}
          <Tabs.Panel value="overview" pt="lg">
            <Stack gap="lg">
              {description && (
                <Stack gap="sm">
                  <SectionHeading icon={<WindowNoteIcon size={18} alt="" />}>
                    Description
                  </SectionHeading>
                  <Paper withBorder radius="md" p="md">
                    <MailMessageViewer
                      content={sanitizeFormattedEveString(description)}
                    />
                  </Paper>
                </Stack>
              )}

              <Stack gap="sm">
                <SectionHeading icon={<WindowInfoIcon size={18} alt="" />}>
                  Identity &amp; Classification
                </SectionHeading>
                <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="sm">
                  <StatCard label="Type ID" value={typeId} />
                  <StatCard
                    label="Group"
                    value={
                      <GroupAnchor groupId={group.id}>{group.name}</GroupAnchor>
                    }
                    sub={`ID ${group.id}`}
                  />
                  <StatCard
                    label="Category"
                    value={
                      <CategoryAnchor categoryId={categoryId}>
                        {category.name}
                      </CategoryAnchor>
                    }
                    sub={`ID ${categoryId}`}
                  />
                  {marketGroup && (
                    <StatCard
                      label="Market Group"
                      value={
                        <MarketGroupAnchor marketGroupId={marketGroup.id}>
                          {marketGroup.name}
                        </MarketGroupAnchor>
                      }
                      sub={`ID ${marketGroup.id}`}
                    />
                  )}
                  <StatCard
                    label="Published"
                    value={booleanBadge(type.published)}
                  />
                </SimpleGrid>
              </Stack>

              {propertyItems.length > 0 && (
                <Stack gap="sm">
                  <SectionHeading
                    icon={
                      <SystemNumberIcon size={18} color="currentColor" alt="" />
                    }
                  >
                    Properties
                  </SectionHeading>
                  <SimpleGrid cols={{ base: 2, sm: 3, md: 4 }} spacing="sm">
                    {propertyItems.map((item) => (
                      <StatCard
                        key={item.label}
                        label={item.label}
                        value={item.value}
                      />
                    ))}
                  </SimpleGrid>
                </Stack>
              )}
            </Stack>
          </Tabs.Panel>

          {/* Combat: an NPC's figures, computed from its dogma attributes */}
          {npcStats && (
            <Tabs.Panel value="combat" pt="lg">
              <Stack gap="lg">
                <Stack gap="sm">
                  <SectionHeading
                    icon={
                      <CategoryCombatIcon
                        size={18}
                        color="currentColor"
                        alt=""
                      />
                    }
                  >
                    Offense &amp; Defense
                  </SectionHeading>
                  <DamageTypeLegend />
                  <NpcCombatStats stats={npcStats} />
                  <Text size="xs" c="dimmed">
                    Computed from its dogma attributes: turret damage from its
                    own, missile damage from the missile it launches. EHP
                    assumes an even spread of the four damage types.
                    {categoryId === DRONE_CATEGORY_ID &&
                      " These are the drone's base figures, before skills, ship bonuses and drone upgrades."}
                  </Text>
                </Stack>
                {npcStats.ewar.length > 0 && (
                  <Stack gap="sm">
                    <SectionHeading
                      icon={
                        <CategoryCombatIcon
                          size={18}
                          color="currentColor"
                          alt=""
                        />
                      }
                    >
                      Abilities
                    </SectionHeading>
                    <NpcEwarTable ewar={npcStats.ewar} />
                  </Stack>
                )}
              </Stack>
            </Tabs.Panel>
          )}

          {/* Attributes */}
          {hasAttributes && (
            <Tabs.Panel value="attributes" pt="lg">
              <Stack gap="lg">
                {sortedDogmaAttributes.length > 0 && (
                  <Stack gap="md">
                    <SectionHeading
                      icon={
                        <SystemTuneIcon size={18} color="currentColor" alt="" />
                      }
                    >
                      Attributes
                    </SectionHeading>
                    {categorizedDogmaAttributes.map((category) => (
                      <Paper
                        key={category.categoryId ?? "uncategorized"}
                        withBorder
                        radius="md"
                        p="sm"
                      >
                        <Stack gap="xs">
                          <Text
                            fw={700}
                            size="sm"
                            c="bright"
                            tt="uppercase"
                            style={{ letterSpacing: "0.04em" }}
                          >
                            {category.categoryLabel}
                          </Text>
                          <Table highlightOnHover verticalSpacing="xs">
                            <Table.Tbody>
                              {category.attributes.map((attribute) => {
                                const { attributeId, iconId, unitId } =
                                  attribute;
                                const unit = unitId
                                  ? {
                                      unitId,
                                      symbol: dogmaMeta.unitSymbols[unitId],
                                    }
                                  : undefined;
                                const label =
                                  attribute.displayName ?? attribute.name;
                                return (
                                  <Table.Tr key={attributeId}>
                                    <Table.Td style={{ width: 36 }}>
                                      {iconId ? (
                                        <EveIconAvatar
                                          iconId={iconId}
                                          size="sm"
                                          alt={label}
                                        />
                                      ) : null}
                                    </Table.Td>
                                    <Table.Td>
                                      <DogmaAttributeAnchor
                                        attributeId={attributeId}
                                      >
                                        {label ?? `Attribute ${attributeId}`}
                                      </DogmaAttributeAnchor>
                                    </Table.Td>
                                    <Table.Td ta="right">
                                      <AttributeValue
                                        value={attribute.value}
                                        unit={unit}
                                      />
                                    </Table.Td>
                                  </Table.Tr>
                                );
                              })}
                            </Table.Tbody>
                          </Table>
                        </Stack>
                      </Paper>
                    ))}
                  </Stack>
                )}

                {sortedDogmaEffects.length > 0 && (
                  <Stack gap="sm">
                    <SectionHeading
                      icon={
                        <CategoryPowerIcon
                          size={18}
                          color="currentColor"
                          alt=""
                        />
                      }
                    >
                      Effects
                    </SectionHeading>
                    {groupedDogmaEffects.map((group) => (
                      <Paper
                        key={group.category?.effectCategoryId ?? "other"}
                        withBorder
                        radius="md"
                        p="sm"
                      >
                        <Stack gap="xs">
                          {/* One uncategorized group means no category data, not a group worth naming. */}
                          {(group.category !== null ||
                            groupedDogmaEffects.length > 1) && (
                            <EffectCategoryHeading category={group.category} />
                          )}
                          <Table highlightOnHover verticalSpacing="xs">
                            <Table.Thead>
                              <Table.Tr>
                                <Table.Th>Effect</Table.Th>
                                <Table.Th ta="right">Default</Table.Th>
                              </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                              {group.items.map((effect) => (
                                <Table.Tr key={effect.effectId}>
                                  <Table.Td>
                                    <TypeEffectCell
                                      effectId={effect.effectId}
                                      meta={effect.meta}
                                    />
                                  </Table.Td>
                                  <Table.Td ta="right">
                                    {booleanBadge(effect.meta.isDefault)}
                                  </Table.Td>
                                </Table.Tr>
                              ))}
                            </Table.Tbody>
                          </Table>
                        </Stack>
                      </Paper>
                    ))}
                  </Stack>
                )}
              </Stack>
            </Tabs.Panel>
          )}

          {/* Synchronizer — a rig's scaling, or the rigs a module powers */}
          {showSynchronizer && (
            <Tabs.Panel value="synchronizer" pt="lg">
              <SynchronizerTab synchronizer={synchronizer} />
            </Tabs.Panel>
          )}

          {/* Production */}
          {showProduction && (
            <Tabs.Panel value="production" pt="lg">
              <ProductionTab typeId={typeId} production={production} />
            </Tabs.Panel>
          )}

          {/* Variations — Tech I base, Tech II, faction, deadspace, officer */}
          {hasVariations && (
            <Tabs.Panel value="variations" pt="lg">
              <ItemVariations typeId={typeId} variations={variations} />
            </Tabs.Panel>
          )}

          {/* Market */}
          {hasMarket && (
            <Tabs.Panel value="market" pt="lg">
              <Stack gap="lg">
                <TypeMarketBreadcrumbs typeId={typeId} fz="sm" />
                <Stack gap="sm">
                  <SectionHeading
                    icon={
                      <CategoryIskIcon size={18} color="currentColor" alt="" />
                    }
                  >
                    Jita / The Forge
                  </SectionHeading>
                  <SimpleGrid cols={{ base: 2, sm: 3 }} spacing="sm">
                    {marketStats && (
                      <StatCard
                        label="Jita Buy"
                        value={
                          <ISKAmount amount={marketStats.buy.percentile} />
                        }
                      />
                    )}
                    {marketStats && (
                      <StatCard
                        label="Jita Split"
                        value={
                          <ISKAmount
                            amount={
                              (marketStats.buy.percentile +
                                marketStats.sell.percentile) /
                              2
                            }
                          />
                        }
                      />
                    )}
                    {marketStats && (
                      <StatCard
                        label="Jita Sell"
                        value={
                          <ISKAmount amount={marketStats.sell.percentile} />
                        }
                      />
                    )}
                    {marketPrice?.average_price !== undefined && (
                      <StatCard
                        label="Average Price"
                        value={<ISKAmount amount={marketPrice.average_price} />}
                      />
                    )}
                    {marketPrice?.adjusted_price !== undefined && (
                      <StatCard
                        label="Adjusted Price"
                        value={
                          <ISKAmount amount={marketPrice.adjusted_price} />
                        }
                      />
                    )}
                  </SimpleGrid>
                  <Text size="xs" c="dimmed">
                    Regional statistics powered by{" "}
                    <Anchor
                      href="https://www.fuzzwork.co.uk"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      fuzzwork.co.uk
                    </Anchor>
                    . Average and adjusted prices are Fenris Creations&apos;
                    global ESI estimates.
                  </Text>
                </Stack>
              </Stack>
            </Tabs.Panel>
          )}

          {/* Contracts — every public contract that listed this type */}
          <Tabs.Panel value="contracts" pt="lg">
            <ContractHistoryTab subject="type" id={typeId} />
          </Tabs.Panel>

          {/* Insurance */}
          {insurance && (
            <Tabs.Panel value="insurance" pt="lg">
              <InsuranceTab typeId={typeId} latest={insurance} />
            </Tabs.Panel>
          )}

          {/* Type Lists — the SDE's named item sets this type belongs to */}
          {typeLists.length > 0 && (
            <Tabs.Panel value="type-lists" pt="lg">
              <Stack gap="lg">
                <Text size="sm" c="dimmed">
                  The game uses{" "}
                  <Anchor
                    component={HoverPrefetchLink}
                    href="/type-lists"
                    size="sm"
                  >
                    type lists
                  </Anchor>{" "}
                  to decide which items a rule applies to. A list names the
                  categories, groups and types it includes and excludes.
                </Text>
                {memberTypeLists.length > 0 && (
                  <Stack gap="sm">
                    <SectionHeading
                      icon={
                        <SystemDetailsViewIcon
                          size={18}
                          color="currentColor"
                          alt=""
                        />
                      }
                    >
                      Member of {memberTypeLists.length}{" "}
                      {memberTypeLists.length === 1 ? "list" : "lists"}
                    </SectionHeading>
                    <TypeListMatchTable typeLists={memberTypeLists} />
                  </Stack>
                )}
                {excludedTypeLists.length > 0 && (
                  <Stack gap="sm">
                    <SectionHeading
                      icon={
                        <SystemBlockBanIcon
                          size={18}
                          color="currentColor"
                          alt=""
                        />
                      }
                    >
                      Excluded from {excludedTypeLists.length}{" "}
                      {excludedTypeLists.length === 1 ? "list" : "lists"}
                    </SectionHeading>
                    <Text size="sm" c="dimmed">
                      These lists include this item&apos;s category, group or
                      type, then carve it back out with an exclude rule.
                    </Text>
                    <TypeListMatchTable typeLists={excludedTypeLists} />
                  </Stack>
                )}
              </Stack>
            </Tabs.Panel>
          )}

          {/* History — per-build change timeline, fetched when the tab opens */}
          <Tabs.Panel value="history" pt="lg">
            <FetchedEntityHistory entityType="type" entityId={typeId} />
          </Tabs.Panel>
        </Tabs>
      </Stack>
    </Container>
  );
}
