import { AGENCY_DAYS, getAgencyOverview } from "@statwide/domain/client-reports";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/server/session";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";

export const metadata: Metadata = { title: "All clients" };
export const dynamic = "force-dynamic";

const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
const num = (v: number | null) => (v === null ? "—" : v.toLocaleString("en-US"));

/** A17 agency view: every client brand across the organizations this person belongs to. */
export default async function AgencyPage() {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in");
  const rows = await getAgencyOverview(user.id);
  return (
    <main className="mx-auto max-w-6xl space-y-4 p-6">
      <div>
        <h1 className="text-xl font-semibold">All clients</h1>
        <p className="text-sm text-muted-foreground">
          Last {AGENCY_DAYS} days for every brand in your organizations, weakest AI visibility first. Visits and leads
          show only where your role may see revenue data.
        </p>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No brands yet.</p>
      ) : (
        <Table aria-label="All clients">
          <TableHeader>
            <TableRow>
              <TableHead>Client</TableHead>
              <TableHead>Brand</TableHead>
              <TableHead className="text-right">AI answers</TableHead>
              <TableHead className="text-right">Mentioned</TableHead>
              <TableHead className="text-right">AI visits</TableHead>
              <TableHead className="text-right">AI leads</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {[...rows]
              .sort((a, b) => (a.mentionRate ?? -1) - (b.mentionRate ?? -1) || a.brandName.localeCompare(b.brandName))
              .map((r) => (
                <TableRow key={r.brandId}>
                  <TableCell>{r.organizationName}</TableCell>
                  <TableCell>
                    <Link
                      className="font-medium hover:underline"
                      href={`/o/${r.organizationSlug}/brands/${r.brandId}` as Route}
                    >
                      {r.brandName}
                    </Link>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{num(r.answers)}</TableCell>
                  <TableCell className="text-right tabular-nums">{pct(r.mentionRate)}</TableCell>
                  <TableCell className="text-right tabular-nums">{num(r.aiVisits)}</TableCell>
                  <TableCell className="text-right tabular-nums">{num(r.aiLeads)}</TableCell>
                </TableRow>
              ))}
          </TableBody>
        </Table>
      )}
    </main>
  );
}
