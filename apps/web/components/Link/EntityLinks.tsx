"use client";

import type { ReactNode } from "react";

import type { EntityLinks } from "@jitaspace/ui";
import { EntityLinksProvider } from "@jitaspace/ui";

import { entityPath } from "~/lib/entityPath";
import { HoverPrefetchLink } from "./HoverPrefetchLink";

const WEB_ENTITY_LINKS: EntityLinks = {
  href: entityPath,
  component: HoverPrefetchLink,
};

/**
 * Gives `@jitaspace/ui`'s entity cards the web app's routes, linked with
 * `HoverPrefetchLink`. A client component so the root layout, a server
 * component, can mount it: the routes are a function, which cannot cross from
 * server to client as a prop.
 */
export const WebEntityLinksProvider = ({
  children,
}: {
  children: ReactNode;
}) => (
  <EntityLinksProvider links={WEB_ENTITY_LINKS}>{children}</EntityLinksProvider>
);
