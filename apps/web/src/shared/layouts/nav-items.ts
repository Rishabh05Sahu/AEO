/** Icon keys keep nav items serializable across the server/client boundary (see sidebar-nav.tsx). */
export type NavIcon =
  | "home"
  | "notifications"
  | "visibility"
  | "brands"
  | "team"
  | "organization"
  | "usage"
  | "alerts"
  | "audit"
  | "skills"
  | "keys"
  | "webhooks"
  | "billing";

export interface NavItem {
  label: string;
  href: string;
  icon: NavIcon;
  /** Match the exact path only (used for section index pages). */
  exact?: boolean;
}

export interface NavSection {
  label: string;
  items: NavItem[];
}

/**
 * Navigation for the modules that are actually implemented. Sections follow the product IA
 * (docs/product/master-prd.md); add items here as each module ships, not before.
 */
export function buildNavigation(
  orgSlug: string,
  options: { canReadAudit: boolean; canManageKeys?: boolean; canManageWebhooks?: boolean; canManageBilling?: boolean },
): NavSection[] {
  const base = `/o/${orgSlug}`;
  const settings: NavItem[] = [
    { label: "Brands", href: `${base}/brands`, icon: "brands" },
    { label: "Team", href: `${base}/settings/team`, icon: "team" },
    { label: "Organization", href: `${base}/settings/organization`, icon: "organization" },
    { label: "Usage", href: `${base}/settings/usage`, icon: "usage" },
    { label: "Alert preferences", href: `${base}/settings/alerts`, icon: "alerts" },
  ];
  if (options.canManageBilling) {
    settings.push({ label: "Billing", href: `${base}/settings/billing`, icon: "billing" });
  }
  if (options.canManageKeys) {
    settings.push({ label: "API keys", href: `${base}/settings/api-keys`, icon: "keys" });
  }
  if (options.canManageWebhooks) {
    settings.push({ label: "Webhooks", href: `${base}/settings/webhooks`, icon: "webhooks" });
  }
  if (options.canReadAudit) {
    settings.push({ label: "Audit log", href: `${base}/settings/audit-log`, icon: "audit" });
  }
  return [
    {
      label: "Overview",
      items: [
        { label: "Home", href: base, icon: "home", exact: true },
        { label: "Notifications", href: `${base}/notifications`, icon: "notifications" },
      ],
    },
    { label: "Discover", items: [{ label: "AI Visibility", href: `${base}/visibility`, icon: "visibility" }] },
    { label: "Library", items: [{ label: "Skills", href: `${base}/skills`, icon: "skills" }] },
    { label: "Settings", items: settings },
  ];
}
