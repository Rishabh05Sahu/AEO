import { createSiteAction, importContactsAction, importDealsAction, updateSiteAction } from "@/modules/revenue/actions";
import { ActionForm } from "@/shared/components/action-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { formatDateTime } from "@/shared/utilities/format";

const field = "grid gap-1.5 text-sm font-medium";

function SiteFields({ hosts, lookbackDays }: { hosts: string; lookbackDays: number }) {
  return (
    <div className="grid gap-3 md:grid-cols-[2fr_1fr]">
      <label className={field}>
        Your site’s hostnames (comma-separated; subdomains included)
        <Input name="allowedHosts" required defaultValue={hosts} />
      </label>
      <label className={field}>
        Lookback window (days)
        <Input name="lookbackDays" type="number" min={7} max={365} required defaultValue={lookbackDays} />
      </label>
    </div>
  );
}

export function CreateSiteCard({ orgSlug, brandId, domain }: { orgSlug: string; brandId: string; domain: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Set up tracking</CardTitle>
        <CardDescription>
          A small first-party script on your site records visits and which AI assistant sent them. Only your listed
          hostnames can send events.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ActionForm
          action={createSiteAction.bind(null, orgSlug, brandId)}
          submitLabel="Set up tracking"
          className="max-w-2xl"
        >
          <SiteFields hosts={domain} lookbackDays={90} />
        </ActionForm>
      </CardContent>
    </Card>
  );
}

interface Site {
  publicKey: string;
  allowedHosts: string[];
  lookbackDays: number;
}

export function TrackingCard(props: {
  orgSlug: string;
  brandId: string;
  site: Site;
  appUrl: string;
  lastEventAt: Date | null;
  canManage: boolean;
}) {
  const snippet = `<script async src="${props.appUrl}/t.js" data-key="${props.site.publicKey}"></script>`;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Tracking script</CardTitle>
        <CardDescription>
          {props.lastEventAt ? `Last event received ${formatDateTime(props.lastEventAt)}.` : "No events received yet."}{" "}
          Add this to every page (before &lt;/head&gt;). Browsers with Global Privacy Control or Do Not Track are not
          tracked; load it after consent where your law requires.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <pre className="overflow-x-auto rounded-md bg-muted p-3 text-xs" aria-label="Tracking snippet">
          {snippet}
        </pre>
        <p className="text-muted-foreground">
          When a visitor signs up, call <code>agp.identify(email)</code> so their visits join the CRM lead (only a
          salted hash is stored), and <code>agp.track(&quot;signup&quot;)</code> to count a conversion.
        </p>
        <p className="text-muted-foreground">
          Online store without Shopify or WooCommerce? Call <code>agp.cart(49.5, &quot;USD&quot;)</code> when a product
          is added, <code>agp.checkout(49.5, &quot;USD&quot;)</code> when checkout starts, and{" "}
          <code>agp.purchase(&#123; orderId: &quot;1001&quot;, value: 49.5, currency: &quot;USD&quot; &#125;)</code> on
          the order confirmation page. Each order id is counted once and credited to the visit it happened in.
        </p>
        {props.canManage ? (
          <ActionForm
            action={updateSiteAction.bind(null, props.orgSlug, props.brandId)}
            submitLabel="Save"
            className="max-w-2xl"
          >
            <SiteFields hosts={props.site.allowedHosts.join(", ")} lookbackDays={props.site.lookbackDays} />
          </ActionForm>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function CrmImportCard(props: {
  orgSlug: string;
  brandId: string;
  imports: { id: string; kind: string; filename: string; rows: number; createdAt: Date }[];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">CRM data</CardTitle>
        <CardDescription>
          Upload contact and deal exports from HubSpot, Salesforce or Pipedrive (CSV). Contacts need an email and a
          create date; deals need an id, amount, stage, create date and the contact’s email. Emails are hashed on
          arrival and never stored. HubSpot can also be connected directly above; Salesforce and Pipedrive use exports
          for now.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-2">
        <ActionForm
          action={importContactsAction.bind(null, props.orgSlug, props.brandId)}
          submitLabel="Import contacts"
          resetOnSuccess
        >
          <label className={field}>
            Contacts export
            <input type="file" name="file" accept=".csv,text/csv" required className="text-sm font-normal" />
          </label>
        </ActionForm>
        <ActionForm
          action={importDealsAction.bind(null, props.orgSlug, props.brandId)}
          submitLabel="Import deals"
          resetOnSuccess
        >
          <label className={field}>
            Deals export
            <input type="file" name="file" accept=".csv,text/csv" required className="text-sm font-normal" />
          </label>
          <label className={field}>
            Currency when the file has no currency column
            <Input name="defaultCurrency" required defaultValue="USD" maxLength={3} />
          </label>
        </ActionForm>
        {props.imports.length ? (
          <ul className="text-sm text-muted-foreground md:col-span-2" aria-label="CRM imports">
            {props.imports.map((i) => (
              <li key={i.id}>
                {i.kind}: {i.filename} · {i.rows} rows · {formatDateTime(i.createdAt)}
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
