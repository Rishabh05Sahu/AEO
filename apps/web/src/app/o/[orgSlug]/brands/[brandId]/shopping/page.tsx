import { getShopping, SHOPPING_PERIODS } from "@acknowleg/domain/shopping";
import { can } from "@acknowleg/tenancy";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { loadBrand } from "@/modules/brands/load-brand";
import { rescanAction } from "@/modules/shopping/actions";
import { ProductTable } from "@/modules/shopping/components/product-table";
import { PromptBuilder } from "@/modules/shopping/components/prompt-builder";
import { ActionButton } from "@/shared/components/action-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { formatDate } from "@/shared/utilities/format";

export const metadata: Metadata = { title: "Shopping" };

export default async function ShoppingPage({
  params,
  searchParams,
}: PageProps<"/o/[orgSlug]/brands/[brandId]/shopping">) {
  const { orgSlug, brandId } = await params;
  const { ctx, brand } = await loadBrand(orgSlug, brandId);
  const data = await getShopping(ctx, brand.id, { days: Number((await searchParams).days) || 30 });
  const base = `/o/${orgSlug}/brands/${brand.id}`;
  const s = data.summary;

  if (data.products.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Shopping</CardTitle>
          <CardDescription>
            No product catalog yet. Connect your Shopify store under{" "}
            <Link href={`${base}/content` as Route} className="underline">
              Content → Publishing destinations
            </Link>{" "}
            and click “Sync products”; products are then tracked in every AI answer the brand’s prompts collect.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-3 text-base">
            Products in AI answers
            <nav className="flex gap-1 text-sm font-normal" aria-label="Period">
              {SHOPPING_PERIODS.map((p) => (
                <Link
                  key={p}
                  href={`${base}/shopping?days=${p}` as Route}
                  aria-current={p === data.days ? "page" : undefined}
                  className="rounded-md border px-2 py-0.5 aria-[current=page]:bg-muted"
                >
                  {p} days
                </Link>
              ))}
            </nav>
          </CardTitle>
          <CardDescription>
            {s.mentionedProducts} of {s.active} active products appeared in {s.answersWithProducts} of the {s.answers}{" "}
            AI answers collected in the last {data.days} days ({data.engines.join(", ") || "no engines yet"}). Answers
            come from the engines’ web-search APIs for the brand’s tracked prompts; a product counts when its full title
            (or, for two-word titles, the title and your brand) or its own page link appears (rules{" "}
            {data.rules.products}). Mentions that only repeat a product the question named, or say the assistant cannot
            find it, are not counted as appearances: {s.askedAbout} answers were asked about a product by name and{" "}
            {s.notRecognized} said they could not find or confirm it. Prices are checked against your catalog where the
            answer states one: {s.priceChecks - s.priceMismatches} of {s.priceChecks} correct.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <ProductTable rows={data.products} />
          {can(ctx, "visibility:run") ? (
            <ActionButton action={rescanAction.bind(null, orgSlug, brand.id)} variant="outline">
              Rescan answers
            </ActionButton>
          ) : null}
        </CardContent>
      </Card>

      {data.priceIssues.length ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Wrong prices in AI answers</CardTitle>
            <CardDescription>The price the answer stated next to the product, against your catalog.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table aria-label="Price mismatches">
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead>Answer said</TableHead>
                  <TableHead>Catalog</TableHead>
                  <TableHead>Where</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.priceIssues.map((p) => (
                  <TableRow key={`${p.snapshotId}-${p.product}`}>
                    <TableCell>{p.product}</TableCell>
                    <TableCell className="tabular-nums">{p.stated}</TableCell>
                    <TableCell className="tabular-nums">{p.catalog}</TableCell>
                    <TableCell className="text-xs">
                      <Link href={`${base}/answers/${p.snapshotId}` as Route} className="underline">
                        {p.engine} · {formatDate(p.collectedAt)}
                      </Link>
                      <div className="text-muted-foreground">“{p.excerpt}”</div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Listing health</CardTitle>
          <CardDescription>
            {s.withIssues} of {s.active} active products have something that makes them harder for AI assistants to
            find, quote or link (rules {data.rules.health}); open “to fix” in the table above for each fix.
          </CardDescription>
        </CardHeader>
      </Card>

      {can(ctx, "prompt:write") ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Shopping prompts</CardTitle>
            <CardDescription>
              Track buyer questions about your products. They are added to the brand’s prompts and answered by every
              configured engine on the monitoring schedule.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PromptBuilder
              orgSlug={orgSlug}
              brandId={brand.id}
              products={data.products.filter((p) => p.status === "active").map((p) => ({ id: p.id, title: p.title }))}
            />
          </CardContent>
        </Card>
      ) : null}

      <p className="text-xs text-muted-foreground">
        Catalog:{" "}
        {data.stores
          .map((st) => `${st.name} (${st.products} products${st.connected ? "" : ", disconnected"})`)
          .join(", ")}
        . ChatGPT Shopping and Google Shopping placements are not exposed by an official API and are not measured.
      </p>
    </div>
  );
}
