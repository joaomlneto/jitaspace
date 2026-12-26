import type { ShipTreeFaction } from "@jitaspace/ship-tree/factions";
import { SHIP_TREE_FACTIONS } from "@jitaspace/ship-tree/factions";

import { prisma } from "~/lib/db";
import { cacheSdeRead } from "~/lib/sdeCache";

export interface ShipTreeFactionShips {
  faction: ShipTreeFaction;
  /** The tree's groups, such as "Navy Frigate", from small hulls to large. */
  groups: {
    shipTreeGroupId: number;
    name: string;
    ships: { typeId: number; name: string }[];
  }[];
}

/**
 * The ships in each faction's tree, for the list under the tree. The tree
 * itself is drawn in the browser, so this list is what the page's HTML says
 * about ships.
 *
 * Uncaught on purpose: see "Never catch a database error inside a
 * `"use cache"` scope" in CLAUDE.md.
 */
export async function getShipTreeShips(): Promise<ShipTreeFactionShips[]> {
  "use cache";
  cacheSdeRead();

  const ships = await prisma.type.findMany({
    select: {
      typeId: true,
      name: true,
      factionId: true,
      shipTreeGroup: { select: { shipTreeGroupId: true, name: true } },
    },
    where: {
      published: true,
      isDeleted: false,
      shipTreeGroupId: { not: null },
      factionId: { in: SHIP_TREE_FACTIONS.map((faction) => faction.id) },
    },
    // CCP numbers the groups roughly by hull size.
    orderBy: [{ shipTreeGroupId: "asc" }, { name: "asc" }],
  });

  return SHIP_TREE_FACTIONS.map((faction) => {
    const groups = new Map<number, ShipTreeFactionShips["groups"][number]>();
    for (const { typeId, name, factionId, shipTreeGroup } of ships) {
      if (factionId !== faction.id || !shipTreeGroup) continue;
      const group = groups.get(shipTreeGroup.shipTreeGroupId) ?? {
        ...shipTreeGroup,
        ships: [],
      };
      group.ships.push({ typeId, name });
      groups.set(group.shipTreeGroupId, group);
    }
    return { faction, groups: [...groups.values()] };
  }).filter(({ groups }) => groups.length > 0);
}
