import sharp from "sharp";

/**
 * Open an image with its colours as stored. The blueprint frames carry a colour
 * profile that the client ignores; applying it, as sharp does by default, turns
 * them a deeper blue than they are in the game.
 */
const open = (image: Buffer) => sharp(image, { ignoreIcc: true });

/** The two layers of a blueprint's, reaction formula's or relic's frame. */
export interface FrameLayers {
  /** The coloured grid behind the item. */
  background: Buffer;
  /** A faint grid added to the light on top of the item. */
  glow: Buffer;
}

/** Put an item's icon in a frame, at the frame's own size (64px). */
async function compositeFrame(
  icon: Buffer,
  frame: FrameLayers,
): Promise<Buffer> {
  const { width, height } = await open(frame.background).metadata();
  const fittedIcon = await open(icon)
    .resize(width, height, { fit: "fill" })
    .png()
    .toBuffer();

  return open(frame.background)
    .ensureAlpha()
    .composite([{ input: fittedIcon }, { input: frame.glow, blend: "add" }])
    .png()
    .toBuffer();
}

/**
 * Stamp a meta-group tier badge onto the top-left corner of an icon.
 *
 * Every badge covers a quarter of the icon's width (16px on a 64px icon), pinned
 * to the (0, 0) corner. The overlays' own sizes differ (the structure ones are
 * larger), so they say nothing about how big to draw them. A few icons are a
 * pixel or two off 64px, so the badge is sized in steps of 8px: stretching it
 * from 16px to 17px would only blur it.
 */
async function compositeBadge(icon: Buffer, badge: Buffer): Promise<Buffer> {
  const { width } = await open(icon).metadata();
  const badgeSize = Math.max(1, Math.round(width / 32)) * 8;

  const scaledBadge = await open(badge)
    .resize(badgeSize, badgeSize, { fit: "fill" })
    .png()
    .toBuffer();

  return open(icon)
    .ensureAlpha()
    .composite([{ input: scaledBadge, top: 0, left: 0 }])
    .png()
    .toBuffer();
}

/**
 * Add a type's frame and tier badge to its bare icon, as CCP's client does when
 * it draws one: the files themselves carry neither.
 */
export async function composeIcon(
  icon: Buffer,
  layers: { frame: FrameLayers | null; badge: Buffer | null },
): Promise<Buffer> {
  const framed = layers.frame ? await compositeFrame(icon, layers.frame) : icon;
  return layers.badge ? compositeBadge(framed, layers.badge) : framed;
}
