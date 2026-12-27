import type { LPStoreItemType } from "~/components/LPStore/itemType";
import { prisma } from "~/lib/db";

/**
 * The items LP store offers mention, with what each blueprint among them
 * builds. A failed query throws, as the cached pages calling this need.
 */
export async function readLpStoreItemTypes(
  typeIds: number[],
): Promise<LPStoreItemType[]> {
  const types = await prisma.type.findMany({
    select: {
      typeId: true,
      name: true,
      group: {
        select: {
          groupId: true,
          name: true,
          category: { select: { categoryId: true, name: true } },
        },
      },
      blueprint: {
        select: {
          activities: {
            select: {
              products: {
                select: {
                  quantity: true,
                  productType: { select: { typeId: true, name: true } },
                },
                where: { isDeleted: false },
              },
              materials: {
                select: { materialTypeId: true, quantity: true },
                where: { isDeleted: false },
              },
            },
            where: { activity: "manufacturing", isDeleted: false },
          },
        },
      },
    },
    where: { typeId: { in: typeIds } },
  });

  return types.map(({ blueprint, ...type }) => {
    // One manufacturing activity per blueprint, and one product per activity.
    const manufacturing = blueprint?.activities[0];
    const product = manufacturing?.products[0];
    if (!manufacturing || !product) return type;
    return {
      ...type,
      blueprint: {
        product: { ...product.productType, quantity: product.quantity },
        materials: manufacturing.materials.map((material) => ({
          typeId: material.materialTypeId,
          quantity: material.quantity,
        })),
      },
    };
  });
}
