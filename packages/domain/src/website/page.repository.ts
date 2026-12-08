import type { Tx } from "@acknowleg/db";
import type { PageType } from "./classify-page";

const CHUNK_SIZE = 500;

export interface PageRow {
  url: string;
  path: string;
  pageType: PageType;
  lastModified: Date | null;
}

/**
 * Upserts the pages listed by one inventory run in bulk and returns how many were new.
 * Pages missing from this run keep their old `last_seen_run_id`, which marks them as removed.
 */
export async function upsertPages(
  tx: Tx,
  scope: { organizationId: string; brandId: string; runId: string },
  rows: PageRow[],
): Promise<number> {
  let inserted = 0;
  for (let start = 0; start < rows.length; start += CHUNK_SIZE) {
    const chunk = rows.slice(start, start + CHUNK_SIZE);
    const result = await tx.$queryRaw<{ inserted: boolean }[]>`
      INSERT INTO website_pages
        (id, organization_id, brand_id, url, path, page_type, last_modified, first_seen_at, last_seen_at, last_seen_run_id)
      SELECT uuidv7(), ${scope.organizationId}::uuid, ${scope.brandId}::uuid, u.url, u.path, u.page_type,
             u.last_modified, now(), now(), ${scope.runId}::uuid
      FROM unnest(
        ${chunk.map((r) => r.url)}::text[],
        ${chunk.map((r) => r.path)}::text[],
        ${chunk.map((r) => r.pageType)}::text[],
        ${chunk.map((r) => r.lastModified?.toISOString() ?? null)}::timestamp[]
      ) AS u(url, path, page_type, last_modified)
      ON CONFLICT (brand_id, url) DO UPDATE SET
        path = EXCLUDED.path,
        page_type = EXCLUDED.page_type,
        last_modified = EXCLUDED.last_modified,
        last_seen_at = now(),
        last_seen_run_id = EXCLUDED.last_seen_run_id
      RETURNING (xmax = 0) AS inserted`;
    inserted += result.filter((row) => row.inserted).length;
  }
  return inserted;
}
