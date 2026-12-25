import type { ReactNode } from "react";

import { ScopeGuard, scopeGuardFeature } from "~/components/ScopeGuard";
import { characterApps } from "~/config/apps";

export default function RouteLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <ScopeGuard
      feature={scopeGuardFeature(characterApps.mail)}
      requiredScopes={[
        "esi-mail.organize_mail.v1",
        "esi-mail.read_mail.v1",
        "esi-mail.send_mail.v1",
        "esi-search.search_structures.v1",
        "esi-characters.read_contacts.v1",
      ]}
    >
      {children}
    </ScopeGuard>
  );
}
