import { NextResponse, type NextRequest } from "next/server";
import { dashboardAccessError } from "@/lib/dashboard-auth";
import { dashboardAuthDisabled } from "@/lib/env";
import { safeNext } from "@/lib/ui/redirect";

export async function proxy(request: NextRequest) {
  const { pathname, origin, search, searchParams } = request.nextUrl;
  if (pathname === "/login" && dashboardAuthDisabled()) {
    const next = safeNext(searchParams.get("next"), origin);
    return NextResponse.redirect(new URL(next, request.url), { headers: { "Cache-Control": "no-store" } });
  }
  const dashboard = pathname === "/dashboard" || pathname.startsWith("/dashboard/");
  const protectedApi = pathname.startsWith("/api/")
    && pathname !== "/api/auth/login" && pathname !== "/api/webhooks/callkaro";
  if (!dashboard && !protectedApi) return NextResponse.next();

  const error = await dashboardAccessError(request, origin);
  if (dashboard && error?.status === 401 && !request.headers.has("Authorization")) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", pathname + search);
    return NextResponse.redirect(login, { headers: { "Cache-Control": "no-store" } });
  }
  return error ?? NextResponse.next();
}

export const config = { matcher: ["/login", "/dashboard/:path*", "/api/:path*"] };
