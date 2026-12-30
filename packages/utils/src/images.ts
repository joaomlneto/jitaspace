/** Our icon server (`apps/icon-server`), which serves every item image. */
export const ICON_SERVER_URL = "https://icons.jita.space";

/** `bp` and `bpc` are a blueprint's original and copy. */
export type TypeImageVariation = "icon" | "render" | "bp" | "bpc";

/**
 * An inventory type's image. `icon` exists for every type that has any image
 * (a blueprint's is its `bp`); the others only for some. `size` must be a power
 * of two from 32 to 1024 (see `esiImageSizeClamp`).
 */
export const typeImageUrl = (
  typeId: number | string,
  variation: TypeImageVariation,
  size: number,
) => `${ICON_SERVER_URL}/types/${typeId}/${variation}?size=${size}`;
