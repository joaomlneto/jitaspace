import type { ReactNode } from "react";

import { ScopeGuard, scopeGuardFeature } from "~/components/ScopeGuard";
import { characterApps } from "~/config/apps";
import { pageMetadata } from "~/lib/metadata";

export const metadata = pageMetadata({
  title: "Calendar",
  description:
    "See your EVE Online calendar events and reply to invitations from the browser.",
  path: "/calendar",
  badge: "Calendar",
});

export default function RouteLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <ScopeGuard
      feature={scopeGuardFeature(characterApps.calendar)}
      requiredScopes={[
        "esi-calendar.read_calendar_events.v1",
        "esi-calendar.respond_calendar_events.v1",
      ]}
    >
      {children}
    </ScopeGuard>
  );
}
