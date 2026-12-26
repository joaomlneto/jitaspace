import type { ReactNode } from "react";

import { pageMetadata } from "~/lib/metadata";

// The page is a client component, so its metadata lives here.
export const metadata = pageMetadata({
  title: "Corporation Assets",
  description:
    "Browse your EVE Online corporation's assets by location, with their estimated value.",
  path: "/assets/corporation",
  badge: "Assets",
});

export default function RouteLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return children;
}
