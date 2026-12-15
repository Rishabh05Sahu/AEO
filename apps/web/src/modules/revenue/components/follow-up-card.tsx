import { FOLLOW_UP_REPEAT_DAYS, type getFollowUpSettings } from "@statwide/domain/leads";
import { updateFollowUpAction } from "@/modules/revenue/lead-actions";
import { ActionForm } from "@/shared/components/action-form";
import { FormField } from "@/shared/components/form-field";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";

type Settings = NonNullable<Awaited<ReturnType<typeof getFollowUpSettings>>>;

/** C2.2: the brand's instant follow-up email to new website leads. */
export function FollowUpCard({
  orgSlug,
  brandId,
  settings,
  canManage,
}: {
  orgSlug: string;
  brandId: string;
  settings: Settings | null;
  canManage: boolean;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Instant follow-up email</CardTitle>
        <CardDescription>
          Replies to every new website lead within a minute, in your words, while they are still interested. It is sent
          from your brand name and replies go to your inbox. To prevent abuse, an address gets at most one automatic
          email every {FOLLOW_UP_REPEAT_DAYS} days, spam leads get none, and a site sends at most{" "}
          {settings?.dailyCap ?? 200} a day.
          {settings?.assistantBookingUrl
            ? " Your booking link (Assistant tab) is added as a Book a meeting button."
            : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {!settings ? (
          <p className="text-muted-foreground">Set up the tracking script on the Attribution tab first.</p>
        ) : canManage ? (
          <ActionForm action={updateFollowUpAction.bind(null, orgSlug, brandId)} submitLabel="Save">
            <label className="flex items-center gap-2">
              <input type="checkbox" name="enabled" defaultChecked={settings.followUpEnabled} />
              Send the follow-up email to new leads
            </label>
            <FormField
              name="subject"
              label="Subject ({first_name} is replaced by the visitor's first name)"
              defaultValue={settings.followUpSubject ?? ""}
              placeholder="Thanks {first_name}, here is what happens next"
              maxLength={150}
            />
            <label className="grid gap-1.5 text-sm font-medium">
              Message (blank lines start new paragraphs)
              <textarea
                name="body"
                rows={6}
                maxLength={3000}
                defaultValue={settings.followUpBody ?? ""}
                placeholder={
                  "Hi {first_name},\n\nThanks for reaching out. Someone from our team will call you within one working day.\n\nThe Acme team"
                }
                className="rounded-md border border-input p-2 text-sm font-normal"
              />
            </label>
            <FormField
              name="replyTo"
              label="Replies go to (optional)"
              type="email"
              defaultValue={settings.followUpReplyTo ?? ""}
              placeholder="sales@yourbrand.com"
              maxLength={254}
            />
            <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
              <FormField
                name="whatsappTemplate"
                label="WhatsApp template (optional, needs WhatsApp in Settings › Alerts)"
                defaultValue={settings.followUpWhatsappTemplate ?? ""}
                placeholder="lead_follow_up"
                hint="An approved template with two body variables: {{1}} first name, {{2}} brand. Sent only to leads who tick a checkbox named whatsapp_opt_in and give a number with country code."
                maxLength={512}
              />
              <FormField
                name="whatsappLanguage"
                label="Language"
                defaultValue={settings.followUpWhatsappLanguage ?? "en"}
                maxLength={6}
              />
            </div>
          </ActionForm>
        ) : (
          <p>Follow-up email is {settings.followUpEnabled ? "on" : "off"}.</p>
        )}
        {settings ? (
          <p className="text-muted-foreground">
            Sent in the last 24 hours: {settings.sentToday} of {settings.dailyCap}.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
