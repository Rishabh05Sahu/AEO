import type { Brand } from "@acknowleg/db";
import type { Route } from "next";
import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { formatDate } from "@/shared/utilities/format";

export function BrandTable({ orgSlug, brands }: { orgSlug: string; brands: Brand[] }) {
  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Brand</TableHead>
            <TableHead>Domain</TableHead>
            <TableHead className="text-right">Added</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {brands.map((brand) => (
            <TableRow key={brand.id}>
              <TableCell className="font-medium">
                <Link href={`/o/${orgSlug}/brands/${brand.id}` as Route} className="hover:underline">
                  {brand.name}
                </Link>
              </TableCell>
              <TableCell className="text-muted-foreground">{brand.domain}</TableCell>
              <TableCell className="text-right text-muted-foreground">{formatDate(brand.createdAt)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
