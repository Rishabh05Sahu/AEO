import { reportDomainOrganization } from "@statwide/domain/client-reports";

export const dynamic = "force-dynamic";

/**
 * A17: Caddy's on-demand TLS asks here before requesting a certificate for an unknown hostname.
 * Only verified agency report domains get one (200); anything else is refused (404).
 */
export async function GET(request: Request) {
  const domain = new URL(request.url).searchParams.get("domain") ?? "";
  const organization = await reportDomainOrganization(domain).catch(() => null);
  return new Response(null, { status: organization ? 200 : 404 });
}
