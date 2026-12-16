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
  | "billing"
  | "settings"
  | "clients"
  | "prompts"
  | "competitors"
  | "shopping"
  | "opportunities"
  | "website"
  | "facts"
  | "content"
  | "projects"
  | "analyst"
  | "agents"
  | "sheets"
  | "revenue"
  | "ads";

export interface NavItem {
  label: string;
  href: string;
  icon: NavIcon;
  /** Match the exact path only (used for section index pages). */
  exact?: boolean;
  /** Extra path prefixes that also mark this item active. */
  alsoActive?: string[];
}

export interface NavSection {
  label: string;
  items: NavItem[];
}

export interface SettingsOptions {
  canReadAudit: boolean;
  canManageKeys?: boolean;
  canManageWebhooks?: boolean;
  canManageBilling?: boolean;
}

/** Workspace links shown under every brand: the product lives in the brand sections above them. */
export function buildNavigation(orgSlug: string, options: { showAgency?: boolean } = {}): NavSection[] {
  const base = `/o/${orgSlug}`;
  const items: NavItem[] = [
    { label: "Home", href: base, icon: "home", exact: true },
    { label: "Notifications", href: `${base}/notifications`, icon: "notifications" },
    { label: "Cross-brand visibility", href: `${base}/visibility`, icon: "visibility" },
    { label: "Skills", href: `${base}/skills`, icon: "skills" },
  ];
  if (options.showAgency) items.push({ label: "All clients", href: "/agency", icon: "clients" });
  items.push({
    label: "Workspace settings",
    href: `${base}/settings/organization`,
    icon: "settings",
    alsoActive: [`${base}/settings`, `${base}/brands`],
  });
  return [{ label: "Workspace", items }];
}

/**
 * One brand's sections, grouped by the job a user came to do: see where they stand, fix it,
 * let agents work on it, and grow revenue from it. Labels stay stable (tests and habits use them).
 */
export function buildBrandNavigation(orgSlug: string, brandId: string): NavSection[] {
  const b = `/o/${orgSlug}/brands/${brandId}`;
  return [
    {
      label: "Monitor",
      items: [
        { label: "Visibility", href: b, icon: "visibility", exact: true, alsoActive: [`${b}/answers`] },
        { label: "Prompts", href: `${b}/prompts`, icon: "prompts" },
        { label: "Competitors", href: `${b}/competitors`, icon: "competitors" },
        { label: "Shopping", href: `${b}/shopping`, icon: "shopping" },
      ],
    },
    {
      label: "Improve",
      items: [
        { label: "Opportunities", href: `${b}/opportunities`, icon: "opportunities" },
        { label: "Website", href: `${b}/website`, icon: "website" },
        { label: "Facts", href: `${b}/facts`, icon: "facts" },
        { label: "Content", href: `${b}/content`, icon: "content" },
        { label: "Projects", href: `${b}/projects`, icon: "projects" },
      ],
    },
    {
      label: "Automate",
      items: [
        { label: "Analyst", href: `${b}/analyst`, icon: "analyst" },
        { label: "Agents", href: `${b}/agents`, icon: "agents" },
        { label: "Sheets", href: `${b}/sheets`, icon: "sheets" },
      ],
    },
    {
      label: "Grow",
      items: [
        { label: "Revenue", href: `${b}/revenue`, icon: "revenue" },
        { label: "Ads", href: `${b}/ads`, icon: "ads" },
        { label: "Settings", href: `${b}/settings`, icon: "settings" },
      ],
    },
  ];
}

/** Workspace settings sub-navigation (settings pages and the brand list). */
export function buildSettingsNavigation(orgSlug: string, options: SettingsOptions): NavItem[] {
  const base = `/o/${orgSlug}`;
  const items: NavItem[] = [
    { label: "Organization", href: `${base}/settings/organization`, icon: "organization" },
    { label: "Brands", href: `${base}/brands`, icon: "brands", exact: true },
    { label: "Team", href: `${base}/settings/team`, icon: "team" },
    { label: "Usage", href: `${base}/settings/usage`, icon: "usage" },
    { label: "Alert preferences", href: `${base}/settings/alerts`, icon: "alerts" },
  ];
  if (options.canManageBilling) items.push({ label: "Billing", href: `${base}/settings/billing`, icon: "billing" });
  if (options.canManageKeys) items.push({ label: "API keys", href: `${base}/settings/api-keys`, icon: "keys" });
  if (options.canManageWebhooks) items.push({ label: "Webhooks", href: `${base}/settings/webhooks`, icon: "webhooks" });
  if (options.canReadAudit) items.push({ label: "Audit log", href: `${base}/settings/audit-log`, icon: "audit" });
  return items;
}

/** The brand id in a pathname like /o/{org}/brands/{uuid}/…, if any. */
export function brandIdFromPath(pathname: string): string | null {
  return /\/brands\/([0-9a-f-]{36})(?:\/|$)/.exec(pathname)?.[1] ?? null;
}

export function isNavItemActive(item: NavItem, pathname: string): boolean {
  if (item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`)) return true;
  return (item.alsoActive ?? []).some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
