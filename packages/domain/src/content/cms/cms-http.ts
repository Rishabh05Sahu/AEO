/** One HTTP exchange with a CMS. The default transport (worker-only) is SSRF-guarded. */
export interface CmsRequest {
  url: string;
  method: "GET" | "POST" | "PATCH";
  headers: Record<string, string>;
  body?: string;
}

export interface CmsResponse {
  status: number;
  body: string;
}

export type CmsHttp = (request: CmsRequest) => Promise<CmsResponse>;

let override: CmsHttp | undefined;

/** Test hook: serve CMS requests without network access. Kept apart from the worker transport. */
export function setCmsHttpOverride(http: CmsHttp | undefined): void {
  override = http;
}

export function getCmsHttpOverride(): CmsHttp | undefined {
  return override;
}
