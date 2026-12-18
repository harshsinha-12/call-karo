import { NextResponse, type NextRequest } from "next/server";
import { dashboardAccessError } from "@/lib/dashboard-auth";
import { featureFlags } from "@/lib/env";

export function proxy(request: NextRequest) {
  const { pathname, origin } = request.nextUrl;
  if (pathname === "/api/webhooks/callkaro" || pathname.startsWith("/_next/static/") || featureFlags().demo) {
    return NextResponse.next();
  }
  return dashboardAccessError(request, origin) ?? NextResponse.next();
}

export const config = { matcher: ["/:path*"] };
