import type { PageMetadataInput } from "~/lib/metadata";

/**
 * Title, description and canonical path for a route through `names`, the
 * waypoints' solar systems in order.
 *
 * Every spelling of a route (`/travel/jita/amarr`, `/travel/30000142/Amarr`)
 * declares the one the planner itself writes to the address bar, the systems'
 * own names, as canonical, and anything short of a route declares `/travel`.
 */
export function travelRouteMetadata(names: string[]): PageMetadataInput {
  if (names.length < 2) {
    return {
      title: "Travel Planner",
      description:
        "Plan a route across New Eden in EVE Online, preferring the shortest path or safer high-security space.",
      path: "/travel",
      badge: "Travel Planner",
    };
  }
  const origin = names[0] ?? "";
  const destination = names.at(-1) ?? "";
  const via = names.length > 2 ? `, via ${names.slice(1, -1).join(", ")}` : "";
  return {
    title: `${names.join(" → ")} Route`,
    description: `Plan an EVE Online route from ${origin} to ${destination}${via}, preferring the shortest path or safer high-security space.`,
    path: `/travel/${names.map((name) => encodeURIComponent(name)).join("/")}`,
    badge: "Travel Planner",
  };
}
