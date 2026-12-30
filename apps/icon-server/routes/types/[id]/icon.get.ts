import { createError, defineEventHandler, getQuery, getRouterParam } from "h3";

import { compositeBadge } from "../../../lib/compose";
import { proxyTypeVariation } from "../../../lib/imageserver";
import { resolveResPath } from "../../../lib/resfile";
import {
  isBlueprintType,
  resolveBadgeIconFileByTypeId,
  resolveTypeIcon,
} from "../../../lib/sde";
import { fetchImage, serveFromCdn, setImageHeaders } from "../../../lib/serve";
import { parseSize, resizeToPng } from "../../../lib/size";

/**
 * GET /types/{id}/icon
 *
 * The icon the client shows for a type, served from CCP's resource CDN
 * (resources.eveonline.com): the 64px render icon for ships, drones, structures
 * and the like, the material icon for SKINs, and the flat icon for the rest (see
 * `resolveTypeIcon`). Returns 404 when the type has none of them.
 *
 * For meta-group items (Tech II, faction, officer, …) those files are the *bare*
 * icon; the client adds a coloured tier badge in the corner. We reproduce that
 * by compositing the metaGroup's overlay on top. The official image server does
 * so for only some ships and drones, and has no SKINs. Pass `?badge=0` (also
 * `false` / `none` / `off`) to get the bare icon without the overlay.
 *
 * Blueprints get their `/bp` image: the icon the SDE gives them is the bare
 * product's, which would pass for the product itself in a list. So `/icon` has
 * an image for every type that has any.
 *
 * A trailing extension on the ID is tolerated (`/types/587/icon.png`).
 */
export default defineEventHandler(async (event) => {
  const raw = (getRouterParam(event, "id") ?? "").replace(/\.[a-z0-9]+$/i, "");
  const typeId = Number(raw);
  if (!Number.isInteger(typeId) || typeId <= 0) {
    throw createError({
      statusCode: 400,
      statusMessage: `Invalid type ID: ${raw || "(empty)"}`,
    });
  }

  if (await isBlueprintType(typeId)) {
    return proxyTypeVariation(event, typeId, "bp");
  }

  const icon = await resolveTypeIcon(typeId);
  if (icon === null) {
    throw createError({
      statusCode: 404,
      statusMessage: `No icon for type ${typeId}`,
      message: `No icon for type ${typeId} — the type may not exist, or may have no icon in the current EVE build`,
    });
  }

  // Meta-group tier badge (Tech II "II", faction/officer/… corner). Opt out with
  // ?badge=0.
  const badgeValue: unknown = getQuery(event).badge;
  const badgeOptOut =
    typeof badgeValue === "string" &&
    ["0", "false", "none", "off"].includes(badgeValue.toLowerCase());
  const badgeFile = badgeOptOut
    ? null
    : await resolveBadgeIconFileByTypeId(typeId);
  const badgeUrl = badgeFile ? await resolveResPath(badgeFile) : null;

  // No badge (Tech I, no metaGroup, or the overlay is absent from this build):
  // serve the bare icon bytes unchanged.
  if (!badgeUrl) {
    return serveFromCdn(event, icon.url, icon.file);
  }

  // Composite the badge onto the icon. If anything fails (fetch/decode/Sharp),
  // fall back to the bare icon rather than failing the whole request.
  try {
    const [base, badge] = await Promise.all([
      fetchImage(icon.url, icon.file),
      fetchImage(badgeUrl, badgeFile ?? undefined),
    ]);
    const composited = await compositeBadge(base.body, badge.body);
    const size = parseSize(event);
    const out =
      size === null ? composited : await resizeToPng(composited, size);
    setImageHeaders(event, out.byteLength, "image/png");
    return out;
  } catch {
    return serveFromCdn(event, icon.url, icon.file);
  }
});
