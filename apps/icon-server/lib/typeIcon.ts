import type { H3Event } from "h3";
import { createError, getQuery } from "h3";

import type { TypeIcon } from "./sde";
import { composeIcon } from "./compose";
import { resolveResPath } from "./resfile";
import { resolveBadgeIconFileByTypeId } from "./sde";
import { fetchImage, serveFromCdn, setImageHeaders } from "./serve";
import { parseSize, resizeToPng } from "./size";

/** Fetch a `res:/…` file, or `null` when the current build doesn't have it. */
async function fetchResFile(file: string): Promise<Buffer | null> {
  const url = await resolveResPath(file);
  return url === null ? null : (await fetchImage(url, file)).body;
}

async function fetchFrame(frame: TypeIcon["frame"]) {
  if (frame === null) return null;
  const [background, glow] = await Promise.all([
    fetchResFile(frame.background),
    fetchResFile(frame.glow),
  ]);
  if (background === null || glow === null) {
    // Without its frame a blueprint passes for the item it makes, so an error
    // (which is not cached) beats the bare icon.
    throw createError({
      statusCode: 502,
      statusMessage: `${frame.background} is not present in the current EVE build`,
    });
  }
  return { background, glow };
}

/**
 * Serve a type's icon with the frame and tier badge the client gives it, or a
 * 404 when there is no icon. `?badge=0` (also `false` / `none` / `off`) leaves
 * the badge out.
 */
export async function serveTypeIcon(
  event: H3Event,
  typeId: number,
  icon: TypeIcon | null,
): Promise<Buffer> {
  if (icon === null) {
    throw createError({
      statusCode: 404,
      statusMessage: `No icon for type ${typeId}`,
      message: `No icon for type ${typeId} — the type may not exist, or may have no such icon in the current EVE build`,
    });
  }

  const badgeValue: unknown = getQuery(event).badge;
  const badgeOptOut =
    typeof badgeValue === "string" &&
    ["0", "false", "none", "off"].includes(badgeValue.toLowerCase());
  const badgeFile = badgeOptOut
    ? null
    : await resolveBadgeIconFileByTypeId(typeId);

  // Nothing to add: serve the bytes unchanged.
  if (icon.frame === null && badgeFile === null) {
    return serveFromCdn(event, icon.url, icon.file);
  }

  try {
    const [base, frame, badge] = await Promise.all([
      fetchImage(icon.url, icon.file),
      fetchFrame(icon.frame),
      badgeFile === null ? null : fetchResFile(badgeFile),
    ]);
    const composed = await composeIcon(base.body, { frame, badge });
    const size = parseSize(event);
    const out = size === null ? composed : await resizeToPng(composed, size);
    setImageHeaders(event, out.byteLength, "image/png");
    return out;
  } catch (error) {
    if (icon.frame !== null) throw error;
    // A missing badge is no reason to show no icon at all.
    return serveFromCdn(event, icon.url, icon.file);
  }
}
