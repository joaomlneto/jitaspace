/** An item an LP store offer gives or asks for, as the LP store pages read it. */
export interface LPStoreItemType {
  typeId: number;
  name: string;
  group: {
    groupId: number;
    name: string;
    category: { categoryId: number; name: string };
  };
  /** What one run of it builds, when the item is a blueprint. */
  blueprint?: {
    product: { typeId: number; name: string; quantity: number };
    materials: { typeId: number; quantity: number }[];
  };
}
