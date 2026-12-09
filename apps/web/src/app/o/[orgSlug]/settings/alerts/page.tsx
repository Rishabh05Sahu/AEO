import { listBrands } from "@statwide/domain/brands";
import { ALERT_KINDS, getMyAlertPreferences } from "@statwide/domain/notifications";
import type { Metadata } from "next";
import { AlertPreferencesForm } from "@/modules/notifications/components/alert-preferences-form";
import { updateAlertPreferencesAction } from "@/modules/notifications/preferences-actions";
import { WhatsAppCard } from "@/modules/whatsapp/whatsapp-card";
import { requireTenant } from "@/server/tenant";
import { PageHeader } from "@/shared/components/page-header";

export const metadata: Metadata = { title: "Alert preferences" };

export default async function AlertPreferencesPage({ params }: PageProps<"/o/[orgSlug]/settings/alerts">) {
  const { orgSlug } = await params;
  const ctx = await requireTenant(orgSlug);
  const [preferences, brands] = await Promise.all([getMyAlertPreferences(ctx), listBrands(ctx)]);

  const kinds = ALERT_KINDS.map((alert) => ({
    value: alert.kind,
    label: alert.label,
    enabled: !preferences.disabledKinds.includes(alert.kind),
  }));
  const brandOptions = brands.map((brand) => ({
    value: brand.id,
    label: `${brand.name} (${brand.domain})`,
    enabled: !preferences.mutedBrandIds.includes(brand.id),
  }));
  const action = updateAlertPreferencesAction.bind(null, orgSlug, {
    kinds: ALERT_KINDS.map((alert) => alert.kind),
    brandIds: brands.map((brand) => brand.id),
  });

  return (
    <>
      <PageHeader
        title="Alert preferences"
        description="Your personal choices for this organization. Other members are not affected."
      />
      <AlertPreferencesForm action={action} kinds={kinds} brands={brandOptions} />
      <WhatsAppCard ctx={ctx} orgSlug={orgSlug} />
    </>
  );
}
