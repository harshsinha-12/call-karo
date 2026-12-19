import "server-only";
import { allowDashboardLogin } from "./dashboard-login-limit";
import { dashboardAuthDisabled } from "./env";
import { hasDashboardSession } from "./dashboard-session";
import { matchesSecret } from "./secrets";

function reject(status: number, code: string, message: string, headers = new Headers()) {
  headers.set("Cache-Control", "no-store");
  return Response.json({ error: { code, message } }, { status, headers });
}

export function dashboardLoginLimited() {
  return reject(429, "login_rate_limited", "Too many login attempts. Try again shortly.", new Headers({ "Retry-After": "300" }));
}

export function dashboardOriginError(request: Request, origin = new URL(request.url).origin) {
  const callerOrigin = request.headers.get("Origin");
  const isWrite = !["GET", "HEAD", "OPTIONS"].includes(request.method);
  if (isWrite && ((callerOrigin && callerOrigin !== origin) || request.headers.get("Sec-Fetch-Site") === "cross-site")) {
    return reject(403, "origin_forbidden", "Write requests must come from the dashboard origin.");
  }
  return null;
}

export async function dashboardAccessError(request: Request, origin = new URL(request.url).origin) {
  if (dashboardAuthDisabled()) return dashboardOriginError(request, origin);

  const password = process.env.DASHBOARD_PASSWORD;
  if (!password) return reject(503, "dashboard_unconfigured", "Configure the dashboard passcode.");

  if (!hasDashboardSession(request, password)) {
    const authorization = request.headers.get("Authorization");
    const encoded = /^Basic ([A-Za-z0-9+/]+={0,2})$/i.exec(authorization ?? "")?.[1];
    const credentials = encoded ? Buffer.from(encoded, "base64").toString("utf8") : "";
    const passcode = credentials.startsWith("hr:") ? credentials.slice("hr:".length) : null;
    const authenticated = matchesSecret(passcode, password);
    if (encoded) {
      try {
        if (!await allowDashboardLogin(request, password, !authenticated)) return dashboardLoginLimited();
      } catch {
        return reject(503, "login_limit_unavailable", "Dashboard authentication is temporarily unavailable.");
      }
    }
    if (!authenticated) {
      return reject(401, "dashboard_unauthorized", "Enter the dashboard passcode.", new Headers({
        "WWW-Authenticate": 'Basic realm="HireRight Screener", charset="UTF-8"',
      }));
    }
  }

  return dashboardOriginError(request, origin);
}
