/** An item an LP store offer gives or asks for, as the LP store pages read it. */
export interface LPStoreItemType {
  typeId: number;
  name: string;
  group: {
    groupId: number;
    name: string;
    category: { categoryId: number; name: string };
  };
}

/** The Prisma `Type` select that yields an {@link LPStoreItemType}. */
export const LP_STORE_ITEM_TYPE_SELECT = {
  typeId: true,
  name: true,
  group: {
    select: {
      groupId: true,
      name: true,
      category: { select: { categoryId: true, name: true } },
    },
  },
} as const;
