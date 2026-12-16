import { SettingsFrame } from "@/modules/organizations/components/settings-frame";

export default async function SettingsLayout({ children, params }: LayoutProps<"/o/[orgSlug]/settings">) {
  const { orgSlug } = await params;
  return <SettingsFrame orgSlug={orgSlug}>{children}</SettingsFrame>;
}
