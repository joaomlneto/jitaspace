import { createError, defineEventHandler, getRouterParam } from "h3";

import { resolveTypeIcon } from "../../../lib/sde";
import { serveTypeIcon } from "../../../lib/typeIcon";

/**
 * GET /types/{id}/icon
 *
 * The icon the client shows for a type, built from CCP's resource CDN
 * (resources.eveonline.com): the 64px render icon for ships, drones, structures
 * and the like, the material icon for SKINs, and the flat icon for the rest (see
 * `resolveTypeIcon`). Returns 404 when the type has none of them.
 *
 * Those files are the *bare* icon, to which the client adds two things we
 * reproduce: the orange frame of ancient relics, and the coloured tier badge in
 * the corner of meta-group items (Tech II, faction, officer, …). The official
 * image server badges only some ships and drones, and has no SKINs. Pass
 * `?badge=0` (also `false` / `none` / `off`) to leave the badge out.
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

  return serveTypeIcon(event, typeId, await resolveTypeIcon(typeId));
});
