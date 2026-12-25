import type { ScopeGuardFeature } from "./RequestPermissionsBanner";
import type { JitaApp } from "~/config/apps";

/**
 * The logged-out introduction for a page guarded by `ScopeGuard`, taken from
 * its entry in `config/apps`. Not a client module, so server layouts can call
 * it too.
 */
export function scopeGuardFeature(app: JitaApp): ScopeGuardFeature {
  return {
    name: app.name,
    description: app.description,
    icon: <app.Icon width={64} alt="" />,
  };
}
