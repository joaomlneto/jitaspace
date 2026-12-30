import sharp from "sharp";

/**
 * Stamp a meta-group tier badge onto the top-left corner of a type icon,
 * reproducing what `images.evetech.net/types/{id}/icon` bakes in for Tech II,
 * faction, officer, … items. The bare resfile icon carries no badge — CCP's
 * client (and image server) composites the metaGroup's overlay at render time.
 *
 * Every badge covers a quarter of the icon's width (16px on a 64px icon), pinned
 * to the (0, 0) corner. The overlays' own sizes differ (the structure ones are
 * larger), so they say nothing about how big to draw them.
 */
export async function compositeBadge(
  baseIcon: Buffer,
  badge: Buffer,
): Promise<Buffer> {
  const { width } = await sharp(baseIcon).metadata();
  const badgeSize = Math.max(1, Math.round(width / 4));

  const scaledBadge = await sharp(badge)
    .resize(badgeSize, badgeSize, { fit: "fill" })
    .png()
    .toBuffer();

  return sharp(baseIcon)
    .ensureAlpha()
    .composite([{ input: scaledBadge, top: 0, left: 0 }])
    .png()
    .toBuffer();
}
