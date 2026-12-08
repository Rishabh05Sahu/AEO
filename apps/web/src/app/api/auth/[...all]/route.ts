import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/server/auth";

// Resolved per request so that the auth instance (and its database client) is created lazily.
export const GET = (request: Request) => toNextJsHandler(getAuth()).GET(request);
export const POST = (request: Request) => toNextJsHandler(getAuth()).POST(request);
