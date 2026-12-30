import { createError, defineEventHandler, getRouterParam } from "h3";

import { resolveBlueprintIcon } from "../../../lib/sde";
import { serveTypeIcon } from "../../../lib/typeIcon";

/**
 * GET /types/{id}/bpc
 *
 * The image of a blueprint copy, built from the client's own files
 * (see `resolveBlueprintIcon`), with the tier badge of what it makes. Pass
 * `?badge=0` to leave the badge out.
 *
 * Returns 404 for types that are not blueprints. Accepts a power-of-two
 * `?size=` (32–1024).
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

  return serveTypeIcon(
    event,
    typeId,
    await resolveBlueprintIcon(typeId, "bpc"),
  );
});
