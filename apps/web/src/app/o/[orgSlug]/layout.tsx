import { countUnreadNotifications } from "@statwide/domain/notifications";
import { listMyOrganizations } from "@statwide/domain/organizations";
import { can } from "@statwide/tenancy";
import Link from "next/link";
import { UserMenu } from "@/modules/auth/components/user-menu";
import { NotificationBell } from "@/modules/notifications/components/notification-bell";
import { OrgSwitcher } from "@/modules/organizations/components/org-switcher";
import { requireUser } from "@/server/session";
import { requireTenant } from "@/server/tenant";
import { buildNavigation } from "@/shared/layouts/nav-items";
import { Sidebar } from "@/shared/layouts/sidebar";

export default async function OrganizationLayout({ children, params }: LayoutProps<"/o/[orgSlug]">) {
  const { orgSlug } = await params;
  const [user, ctx] = await Promise.all([requireUser(), requireTenant(orgSlug)]);
  const [organizations, unread] = await Promise.all([listMyOrganizations(user.id), countUnreadNotifications(ctx)]);
  const sections = buildNavigation(ctx.organizationSlug, {
    canReadAudit: can(ctx, "audit:read"),
    canManageKeys: can(ctx, "api_key:manage"),
    canManageWebhooks: can(ctx, "webhook:manage"),
    canManageBilling: can(ctx, "billing:manage"),
  });

  return (
    <div className="flex min-h-dvh">
      <Sidebar
        sections={sections}
        header={
          <OrgSwitcher
            current={{ slug: ctx.organizationSlug, name: ctx.organizationName }}
            organizations={organizations}
          />
        }
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-end gap-2 border-b px-6">
          {organizations.length > 1 ? (
            <Link href={"/agency"} className="mr-auto text-sm text-muted-foreground hover:text-foreground">
              All clients
            </Link>
          ) : null}
          <NotificationBell orgSlug={ctx.organizationSlug} unread={unread} />
          <UserMenu name={user.name} email={user.email} />
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 p-6">{children}</main>
      </div>
    </div>
  );
}
