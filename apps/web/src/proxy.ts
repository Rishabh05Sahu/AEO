import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

const INTERNAL_HOST = /^(localhost|127\.0\.0\.1|web|\[::1\])(:\d+)?$/;
const PROTECTED = /^\/(o\/|onboarding|agency)/;

/**
 * A17: on an agency's own report domain only report pages (and their assets) are served; the
 * page itself checks that the domain is verified and the link belongs to that agency.
 * Elsewhere this is an optimistic sign-in redirect only: real authentication and authorization
 * happen server-side in every page, action and route.
 */
export function proxy(request: NextRequest) {
  const appHost = URL.parse(process.env.APP_URL ?? "")?.host;
  const host = request.headers.get("host") ?? "";
  const path = request.nextUrl.pathname;
  if (appHost && host && host !== appHost && !INTERNAL_HOST.test(host)) {
    if (path.startsWith("/r/") || path.startsWith("/_next/") || path === "/favicon.ico") return NextResponse.next();
    return new NextResponse("Not found", { status: 404 });
  }
  if (!PROTECTED.test(path) || getSessionCookie(request)) return NextResponse.next();
  return NextResponse.redirect(new URL("/sign-in", request.url));
}

export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
