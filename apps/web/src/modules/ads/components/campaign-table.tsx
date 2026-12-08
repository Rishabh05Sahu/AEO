import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";

interface Metrics {
  campaign: string;
  impressions: number;
  clicks: number;
  cost: number;
  conversions: number;
  conversionValue: number | null;
  ctr: number | null;
  cpc: number | null;
  cpm: number | null;
  cpa: number | null;
  roas: number | null;
}

const n = (v: number) => v.toLocaleString("en-US");
const money = (v: number | null, currency: string) =>
  v === null ? "—" : v.toLocaleString("en-US", { style: "currency", currency, maximumFractionDigits: 2 });
const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(2)}%`);

/** ADV-05/09..16: as reported by the platform, plus derived metrics ("—" when the denominator is 0). */
export function CampaignTable({ rows, total, currency }: { rows: Metrics[]; total: Metrics; currency: string }) {
  return (
    <div className="overflow-x-auto">
      <Table aria-label="Campaigns">
        <TableHeader>
          <TableRow>
            {["Campaign", "Impr.", "Clicks", "CTR", "Cost", "CPC", "CPM", "Conv.", "CPA", "ROAS"].map((h) => (
              <TableHead key={h} className={h === "Campaign" ? undefined : "text-right"}>
                {h}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {[...rows, total].map((r) => (
            <TableRow key={r.campaign} className={r === total ? "font-medium" : undefined}>
              <TableCell>{r.campaign}</TableCell>
              <TableCell className="text-right tabular-nums">{n(r.impressions)}</TableCell>
              <TableCell className="text-right tabular-nums">{n(r.clicks)}</TableCell>
              <TableCell className="text-right tabular-nums">{pct(r.ctr)}</TableCell>
              <TableCell className="text-right tabular-nums">{money(r.cost, currency)}</TableCell>
              <TableCell className="text-right tabular-nums">{money(r.cpc, currency)}</TableCell>
              <TableCell className="text-right tabular-nums">{money(r.cpm, currency)}</TableCell>
              <TableCell className="text-right tabular-nums">{n(r.conversions)}</TableCell>
              <TableCell className="text-right tabular-nums">{money(r.cpa, currency)}</TableCell>
              <TableCell className="text-right tabular-nums">
                {r.roas === null ? "—" : `${r.roas.toFixed(2)}×`}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
