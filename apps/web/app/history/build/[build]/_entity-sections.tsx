"use client";

import Link from "next/link";
import { Anchor, Badge, Group, List, Text, Title } from "@mantine/core";

import type { EntityChangeRow, EntityNames } from "~/lib/history";
import type { EntityKindChanges } from "~/lib/history-sections";
import {
  collectionMeta,
  entityHistoryHref,
  entityTypeMeta,
} from "~/lib/history";
import { groupEntityChanges } from "~/lib/history-sections";
import { RowSpoiler } from "./_row-spoiler";

/**
 * One kind's names, by id, out of the {@link EntityNames} both callers (the
 * build page and the compare page) read on the server. Rows never fetch their
 * own: one server action per row, run one at a time, took minutes on a large
 * list.
 */
type KindNames = Record<number, string>;

function badgeSuffix(kind: string): string {
  if (kind === "added") return " +";
  if (kind === "removed") return " −";
  return "";
}

function EntityName({
  entityType,
  id,
  names,
}: Readonly<{ entityType: string; id: number; names?: KindNames }>) {
  // Every changed entity has a name, so the kind's label is only ever shown
  // when a lookup failed (or, on the compare page, the names could not be read
  // at all); the row still shows its #id. Never fetched per row.
  return <Text span>{names?.[id] ?? entityTypeMeta(entityType).label}</Text>;
}

function EntityRow({
  entityType,
  id,
  badges,
  names,
}: Readonly<{
  entityType: string;
  id: number;
  badges?: { collection: string; kind: string }[];
  names?: KindNames;
}>) {
  return (
    <Group gap="xs" wrap="nowrap">
      {/* No prefetch: a build lists hundreds of these, and prefetching every
          visible one fired a request per row. */}
      <Anchor
        component={Link}
        href={entityHistoryHref(entityType, id)}
        prefetch={false}
      >
        <EntityName entityType={entityType} id={id} names={names} />{" "}
        <Text span c="dimmed">
          #{id}
        </Text>
      </Anchor>
      {badges?.map(({ collection, kind }) => {
        const meta = collectionMeta(collection);
        return (
          <Badge
            key={`${collection}-${kind}`}
            size="xs"
            variant="dot"
            color={meta.color}
          >
            {meta.label}
            {badgeSuffix(kind)}
          </Badge>
        );
      })}
    </Group>
  );
}

function ChangeList({
  title,
  color,
  entityType,
  rows,
  names,
}: Readonly<{
  title: string;
  color: string;
  entityType: string;
  rows: { id: number; badges?: { collection: string; kind: string }[] }[];
  names?: KindNames;
}>) {
  if (rows.length === 0) return null;
  return (
    <div>
      <Group gap="xs" mb="xs">
        <Title order={4}>{title}</Title>
        <Badge variant="light" color={color}>
          {rows.length.toLocaleString()}
        </Badge>
      </Group>
      <RowSpoiler items={rows} fz="sm">
        {(visible) => (
          <List size="sm" spacing={2}>
            {visible.map((r) => (
              <List.Item key={r.id}>
                <EntityRow
                  entityType={entityType}
                  id={r.id}
                  badges={r.badges}
                  names={names}
                />
              </List.Item>
            ))}
          </List>
        )}
      </RowSpoiler>
    </div>
  );
}

/** New / Removed / Changed sections for one entity kind within a build. */
function EntityTypeSection({
  group,
  names,
}: Readonly<{
  group: EntityKindChanges;
  names?: KindNames;
}>) {
  const { entityType, added, removed, changed } = group;
  const plural = entityTypeMeta(entityType).plural.toLowerCase();
  return (
    <>
      <ChangeList
        title={`New ${plural}`}
        color="green"
        entityType={entityType}
        rows={added.map((id) => ({ id }))}
        names={names}
      />
      <ChangeList
        title={`Removed ${plural}`}
        color="red"
        entityType={entityType}
        rows={removed.map((id) => ({ id }))}
        names={names}
      />
      <ChangeList
        title={`Changed ${plural}`}
        color="blue"
        entityType={entityType}
        rows={changed}
        names={names}
      />
    </>
  );
}

/**
 * Renders a build's decoded-SDE changes as the New / Removed / Changed sections
 * of each entity kind ({@link groupEntityChanges}), ordered type → … → skin.
 */
export function EntityChangeSections({
  changes,
  names,
}: Readonly<{
  changes: EntityChangeRow[];
  names?: EntityNames;
}>) {
  return (
    <>
      {groupEntityChanges(changes).map((group) => (
        <EntityTypeSection
          key={group.entityType}
          group={group}
          names={names?.[group.entityType]}
        />
      ))}
    </>
  );
}
