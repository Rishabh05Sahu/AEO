import { trackerScript } from "@acknowleg/domain/revenue";

/** The first-party tracking script customers add to their pages (see trackerScript). */
export function GET(request: Request) {
  const appUrl = process.env.APP_URL ?? new URL(request.url).origin;
  return new Response(trackerScript(`${appUrl.replace(/\/$/, "")}/api/t`), {
    headers: {
      "content-type": "application/javascript; charset=utf-8",
      "cache-control": "public, max-age=3600",
      "access-control-allow-origin": "*",
    },
  });
}
