import { NextResponse } from "next/server";
import { dashboardOriginError } from "@/lib/dashboard-auth";
import { dashboardCookieName, dashboardCookieOptions } from "@/lib/dashboard-session";
import type { DashboardAuthResponse } from "@/lib/contract";

export function POST(request: Request) {
  const denied = dashboardOriginError(request);
  if (denied) return denied;
  const body: DashboardAuthResponse = { authenticated: false };
  const response = NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(dashboardCookieName, "", dashboardCookieOptions(0));
  return response;
}
