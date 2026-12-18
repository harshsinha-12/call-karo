import { NextResponse, type NextRequest } from "next/server";
import { dashboardAccessError } from "@/lib/dashboard-auth";

export async function proxy(request: NextRequest) {
  const { pathname, origin, search } = request.nextUrl;
  const dashboard = pathname === "/dashboard" || pathname.startsWith("/dashboard/");
  const protectedApi = pathname.startsWith("/api/")
    && !pathname.startsWith("/api/auth/") && pathname !== "/api/webhooks/callkaro";
  if (!dashboard && !protectedApi) return NextResponse.next();

  const error = await dashboardAccessError(request, origin);
  if (dashboard && error?.status === 401 && !request.headers.has("Authorization")) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", pathname + search);
    return NextResponse.redirect(login, { headers: { "Cache-Control": "no-store" } });
  }
  return error ?? NextResponse.next();
}

export const config = { matcher: ["/dashboard/:path*", "/api/:path*"] };
