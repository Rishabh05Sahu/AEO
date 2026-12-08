import { getDb } from "@acknowleg/db";

export const dynamic = "force-dynamic";

/** Liveness + database readiness probe for load balancers. Exposes no internals. */
export async function GET() {
  try {
    await getDb().$queryRaw`SELECT 1`;
    return Response.json({ status: "ok" });
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503 });
  }
}
