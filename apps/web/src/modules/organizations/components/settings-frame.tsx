import { can } from "@statwide/tenancy";
import type { ReactNode } from "react";
import { requireTenant } from "@/server/tenant";
import { buildSettingsNavigation } from "@/shared/layouts/nav-items";
import { SettingsNav } from "./settings-nav";

/** Workspace settings frame: section list on the left, the page on the right. */
export async function SettingsFrame({ orgSlug, children }: { orgSlug: string; children: ReactNode }) {
  const ctx = await requireTenant(orgSlug);
  const items = buildSettingsNavigation(ctx.organizationSlug, {
    canReadAudit: can(ctx, "audit:read"),
    canManageKeys: can(ctx, "api_key:manage"),
    canManageWebhooks: can(ctx, "webhook:manage"),
    canManageBilling: can(ctx, "billing:manage"),
  });
  return (
    <div className="grid gap-6 lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-10">
      <div className="space-y-3 lg:sticky lg:top-20 lg:self-start">
        <p className="px-3 text-xs font-medium tracking-wider text-muted-foreground uppercase">Workspace settings</p>
        <SettingsNav items={items} />
      </div>
      <div className="min-w-0 space-y-6">{children}</div>
    </div>
  );
}
