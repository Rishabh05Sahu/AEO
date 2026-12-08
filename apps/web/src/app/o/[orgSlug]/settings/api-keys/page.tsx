import { listApiKeys } from "@acknowleg/domain/api-keys";
import { API_SCOPES, can } from "@acknowleg/tenancy";
import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { createApiKeyAction, revokeApiKeyAction } from "@/modules/api-keys/actions";
import { CreateKeyForm } from "@/modules/api-keys/create-key-form";
import { requireTenant } from "@/server/tenant";
import { ActionButton } from "@/shared/components/action-button";
import { PageHeader } from "@/shared/components/page-header";
import { Badge } from "@/shared/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { formatDateTime } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "API keys" };

export default async function ApiKeysPage({ params }: PageProps<"/o/[orgSlug]/settings/api-keys">) {
  const { orgSlug } = await params;
  const ctx = await requireTenant(orgSlug);
  if (!can(ctx, "api_key:manage")) forbidden();
  const keys = await listApiKeys(ctx);
  const appUrl = (process.env.APP_URL ?? "").replace(/\/$/, "");

  return (
    <>
      <PageHeader
        title="API keys"
        description="Keys for the REST API and the MCP server. A key acts as the member who created it, limited to its scopes, and stops working if that member leaves."
      />
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Create a key</CardTitle>
            <CardDescription>
              REST:{" "}
              <code>
                {appUrl}/api/v1/orgs/{ctx.organizationId}/…
              </code>{" "}
              (reference: <code>{appUrl}/api/v1/openapi.json</code>). MCP: <code>{appUrl}/api/mcp</code>. Send{" "}
              <code>Authorization: Bearer &lt;key&gt;</code>.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CreateKeyForm action={createApiKeyAction.bind(null, orgSlug)} scopes={[...API_SCOPES]} />
          </CardContent>
        </Card>
        <div className="rounded-lg border">
          <Table aria-label="API keys">
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Key</TableHead>
                <TableHead>Scopes</TableHead>
                <TableHead>Last used</TableHead>
                <TableHead>Status</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {keys.map((k) => {
                const expired = k.expiresAt !== null && k.expiresAt <= new Date();
                return (
                  <TableRow key={k.id}>
                    <TableCell>{k.name}</TableCell>
                    <TableCell>
                      <code>{k.prefix}…</code>
                    </TableCell>
                    <TableCell className="text-xs">{k.scopes.join(", ")}</TableCell>
                    <TableCell className="text-xs">{k.lastUsedAt ? formatDateTime(k.lastUsedAt) : "never"}</TableCell>
                    <TableCell>
                      <Badge variant={k.revokedAt || expired ? "destructive" : "outline"}>
                        {k.revokedAt ? "revoked" : expired ? "expired" : "active"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {k.revokedAt ? null : (
                        <ActionButton action={revokeApiKeyAction.bind(null, orgSlug, k.id)} variant="outline">
                          Revoke
                        </ActionButton>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </div>
    </>
  );
}
