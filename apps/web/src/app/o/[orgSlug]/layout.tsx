import { listBrands } from "@statwide/domain/brands";
import { countUnreadNotifications } from "@statwide/domain/notifications";
import { listMyOrganizations } from "@statwide/domain/organizations";
import { UserMenu } from "@/modules/auth/components/user-menu";
import { NotificationBell } from "@/modules/notifications/components/notification-bell";
import { AppShell } from "@/modules/organizations/components/app-shell";
import { OrgSwitcher } from "@/modules/organizations/components/org-switcher";
import { requireUser } from "@/server/session";
import { requireTenant } from "@/server/tenant";
import { buildNavigation } from "@/shared/layouts/nav-items";

export default async function OrganizationLayout({ children, params }: LayoutProps<"/o/[orgSlug]">) {
  const { orgSlug } = await params;
  const [user, ctx] = await Promise.all([requireUser(), requireTenant(orgSlug)]);
  const [organizations, unread, brands] = await Promise.all([
    listMyOrganizations(user.id),
    countUnreadNotifications(ctx),
    listBrands(ctx),
  ]);

  return (
    <AppShell
      orgSlug={ctx.organizationSlug}
      orgSwitcher={
        <OrgSwitcher
          current={{ slug: ctx.organizationSlug, name: ctx.organizationName }}
          organizations={organizations}
        />
      }
      brands={brands.map((b) => ({ id: b.id, name: b.name, domain: b.domain }))}
      workspace={buildNavigation(ctx.organizationSlug, { showAgency: organizations.length > 1 })}
      topbar={
        <div className="ml-auto flex items-center gap-1">
          <NotificationBell orgSlug={ctx.organizationSlug} unread={unread} />
          <UserMenu name={user.name} email={user.email} />
        </div>
      }
    >
      {children}
    </AppShell>
  );
}
