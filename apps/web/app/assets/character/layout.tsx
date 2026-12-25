import type { ReactNode } from "react";

import { pageMetadata } from "~/lib/metadata";

// The page is a client component, so its metadata lives here.
export const metadata = pageMetadata({
  title: "Character Assets",
  description:
    "Search everything your EVE Online characters own, down to the contents of ships and containers, with its estimated value.",
  path: "/assets/character",
  badge: "Assets",
});

export default function RouteLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return children;
}
