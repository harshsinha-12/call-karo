import { NextResponse } from "next/server";
import { dashboardLoginLimited, dashboardOriginError } from "@/lib/dashboard-auth";
import { allowDashboardLogin } from "@/lib/dashboard-login-limit";
import { createDashboardSession, dashboardCookieName, dashboardCookieOptions, dashboardSessionSeconds } from "@/lib/dashboard-session";
import { dashboardLoginSchema, type DashboardAuthResponse } from "@/lib/contract";
import { dashboardAuthDisabled } from "@/lib/env";
import { handle, HttpError, readJson } from "@/lib/http";
import { matchesSecret } from "@/lib/secrets";

export function POST(request: Request) {
  return handle(async () => {
    const denied = dashboardOriginError(request);
    if (denied) return denied;
    if (dashboardAuthDisabled()) {
      return NextResponse.json<DashboardAuthResponse>({ authenticated: true }, { headers: { "Cache-Control": "no-store" } });
    }
    const password = process.env.DASHBOARD_PASSWORD;
    if (!password) throw new HttpError(503, "dashboard_unconfigured", "Configure the dashboard passcode.");
    if (!await allowDashboardLogin(request, password, true)) return dashboardLoginLimited();

    const { passcode } = dashboardLoginSchema.parse(await readJson(request));
    if (!matchesSecret(passcode, password)) throw new HttpError(401, "dashboard_unauthorized", "Invalid dashboard passcode.");
    const body: DashboardAuthResponse = { authenticated: true };
    const response = NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
    response.cookies.set(dashboardCookieName, createDashboardSession(password), dashboardCookieOptions(dashboardSessionSeconds));
    return response;
  });
}
