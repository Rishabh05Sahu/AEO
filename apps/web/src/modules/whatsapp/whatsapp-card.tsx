import { getWhatsApp } from "@statwide/domain/whatsapp";
import { can, type TenantContext } from "@statwide/tenancy";
import { ActionButton } from "@/shared/components/action-button";
import { ActionForm } from "@/shared/components/action-form";
import { FormField } from "@/shared/components/form-field";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { connectWhatsAppAction, disconnectWhatsAppAction, setMyWhatsAppAction } from "./actions";

const TEMPLATE = "New lead for {{1}}, {{2}}. Name: {{3}}. Page: {{4}}. Open Leads for the contact details.";

/** C2.4: WhatsApp lead alerts: the organization's WhatsApp Business number and each member's own number. */
export async function WhatsAppCard({ ctx, orgSlug }: { ctx: TenantContext; orgSlug: string }) {
  const { connection, myNumber } = await getWhatsApp(ctx);
  const admin = can(ctx, "integration:manage");
  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle className="text-base">WhatsApp lead alerts</CardTitle>
        <CardDescription>
          A WhatsApp message the moment a lead arrives, to the same people as the lead email (only the lead&apos;s owner
          when routing is on). It carries the brand, the source, the first name and the page; email and phone stay in
          the app.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6 text-sm">
        {connection ? (
          <p>
            Sending from WhatsApp Business number ID <code>{connection.phoneNumberId}</code> with template{" "}
            <code>{connection.templateName}</code> ({connection.templateLanguage}).{" "}
            {connection.status === "error" ? (
              <span role="alert" className="text-red-600">
                Last send failed: {connection.statusMessage}
              </span>
            ) : null}
          </p>
        ) : (
          <p className="text-muted-foreground">
            Not connected yet{admin ? "" : "; ask an admin to connect your WhatsApp Business number"}.
          </p>
        )}
        <ActionForm action={setMyWhatsAppAction.bind(null, orgSlug)} submitLabel="Save my number">
          <FormField
            name="number"
            label="My WhatsApp number (international format; leave empty to stop)"
            type="tel"
            defaultValue={myNumber ?? ""}
            placeholder="+919876543210"
            maxLength={20}
          />
        </ActionForm>
        {admin ? (
          <div className="space-y-3 border-t pt-4">
            <p className="font-medium">{connection ? "Replace the connection" : "Connect WhatsApp Business"}</p>
            <p className="text-muted-foreground">
              In Meta Business › WhatsApp Manager, create a <strong>Utility</strong> template with four variables and
              wait for approval, e.g. <code>{TEMPLATE}</code>. Then copy the phone number ID (WhatsApp › API Setup) and
              a system-user access token with <code>whatsapp_business_messaging</code>. The token is stored encrypted.
            </p>
            <ActionForm action={connectWhatsAppAction.bind(null, orgSlug)} submitLabel="Connect">
              <FormField name="phoneNumberId" label="Phone number ID" required maxLength={30} />
              <FormField name="accessToken" label="Access token" type="password" required autoComplete="off" />
              <FormField name="templateName" label="Template name" required placeholder="lead_alert" maxLength={512} />
              <FormField name="templateLanguage" label="Template language" defaultValue="en" maxLength={6} />
            </ActionForm>
            {connection ? (
              <ActionButton action={disconnectWhatsAppAction.bind(null, orgSlug)} variant="outline">
                Disconnect WhatsApp
              </ActionButton>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
