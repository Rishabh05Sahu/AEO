import type { listContentDocuments } from "@acknowleg/domain/content";
import { connectShopifyAction, syncCatalogAction } from "@/modules/content/shopify-actions";
import {
  createConnectionAction,
  disconnectConnectionAction,
  reverifyConnectionAction,
} from "@/modules/content/actions";
import { ActionButton } from "@/shared/components/action-button";
import { ActionForm } from "@/shared/components/action-form";
import { AutoRefresh } from "@/shared/components/auto-refresh";
import { ConfirmActionButton } from "@/shared/components/confirm-action-button";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";

type Data = Awaited<ReturnType<typeof listContentDocuments>>;

const STATUS: Record<string, "default" | "destructive" | "outline" | "secondary"> = {
  ok: "default",
  failed: "destructive",
  verifying: "secondary",
  disconnected: "outline",
  unverified: "outline",
};

interface ConnectionsCardProps {
  orgSlug: string;
  brandId: string;
  data: Pick<Data, "connections" | "secretsConfigured" | "shopifyAvailable" | "catalogProducts">;
  canManage: boolean;
}

/** Where the brand publishes: WordPress sites and Shopify stores. Credentials are encrypted and never shown again. */
export function ConnectionsCard({ orgSlug, brandId, data, canManage }: ConnectionsCardProps) {
  const verifying = data.connections.some((c) => c.status === "verifying");
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Publishing destinations</CardTitle>
        <CardDescription>
          Publish approved content to WordPress (as posts) or Shopify (as blog articles). WordPress uses an application
          password (Users → Profile → Application passwords); Shopify connects through Shopify&apos;s own approval
          screen. Credentials are stored encrypted and never displayed. Shopify stores also sync their product catalog (
          {data.catalogProducts} products imported).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {verifying ? <AutoRefresh /> : null}
        {data.connections.length ? (
          <ul className="divide-y rounded-lg border" aria-label="Publishing destinations">
            {data.connections.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <div>
                  <Badge variant="outline" className="mr-2">
                    {c.kind === "shopify" ? "Shopify" : "WordPress"}
                  </Badge>
                  <span className="font-medium">{c.siteUrl}</span>{" "}
                  <span className="text-muted-foreground">
                    {c.kind === "shopify" ? c.username : `as ${c.username}`}
                  </span>
                  <div className="flex items-center gap-2 pt-1 text-xs">
                    <Badge variant={STATUS[c.status] ?? "outline"}>{c.status}</Badge>
                    {c.statusMessage ? <span className="text-muted-foreground">{c.statusMessage}</span> : null}
                  </div>
                </div>
                {canManage && c.status !== "disconnected" ? (
                  <div className="flex gap-2">
                    {c.kind === "shopify" ? (
                      <ActionButton
                        size="sm"
                        variant="outline"
                        action={syncCatalogAction.bind(null, orgSlug, brandId, c.id)}
                      >
                        Sync products
                      </ActionButton>
                    ) : null}
                    <ActionButton
                      size="sm"
                      variant="outline"
                      action={reverifyConnectionAction.bind(null, orgSlug, brandId, c.id)}
                    >
                      Check again
                    </ActionButton>
                    <ConfirmActionButton
                      size="sm"
                      label="Disconnect"
                      confirmLabel="Disconnect"
                      question="Delete the stored credential?"
                      action={disconnectConnectionAction.bind(null, orgSlug, brandId, c.id)}
                    />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No sites connected.</p>
        )}
        {canManage && data.secretsConfigured ? (
          <ActionForm
            action={createConnectionAction.bind(null, orgSlug, brandId)}
            submitLabel="Connect site"
            resetOnSuccess
            className="rounded-lg border p-3"
          >
            <div className="grid gap-3 md:grid-cols-3">
              <label className="grid gap-1.5 text-sm font-medium">
                Site URL
                <Input name="siteUrl" type="url" required placeholder="https://blog.example.com" />
              </label>
              <label className="grid gap-1.5 text-sm font-medium">
                Username
                <Input name="username" required autoComplete="off" />
              </label>
              <label className="grid gap-1.5 text-sm font-medium">
                Application password
                <Input name="applicationPassword" type="password" required autoComplete="new-password" />
              </label>
            </div>
          </ActionForm>
        ) : null}
        {canManage && data.secretsConfigured && data.shopifyAvailable ? (
          <ActionForm
            action={connectShopifyAction.bind(null, orgSlug, brandId)}
            submitLabel="Connect Shopify store"
            className="rounded-lg border p-3"
          >
            <label className="grid max-w-sm gap-1.5 text-sm font-medium">
              Store address
              <Input name="shop" required placeholder="your-store.myshopify.com" autoComplete="off" />
            </label>
          </ActionForm>
        ) : null}
        {canManage && !data.secretsConfigured ? (
          <p className="text-sm text-muted-foreground">
            Credential storage is not configured on this server (SECRETS_ENCRYPTION_KEY), so sites cannot be connected.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
