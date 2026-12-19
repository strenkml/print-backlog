import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";

/**
 * Cheap gate: bounce requests with no session cookie to /login.
 * Real validation (expiry, ban, permissions) happens in requireActor() and the services.
 * The upload route is excluded from the matcher: Next.js buffers the body of any request that
 * passes through the proxy and truncates it past proxyClientMaxBodySize (10 MB), which breaks
 * larger uploads. That route checks the session itself and answers 401.
 */
export function proxy(request: NextRequest) {
  if (getSessionCookie(request)) return NextResponse.next();
  const login = new URL("/login", request.url);
  const next = request.nextUrl.pathname + request.nextUrl.search;
  if (next !== "/") login.searchParams.set("next", next);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/((?!login|api/auth|api/health|api/prints/[^/]+/attachments|_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png).*)"],
};
