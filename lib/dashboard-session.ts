import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { matchesSecret } from "./secrets";

export const dashboardCookieName = "hireright_session";
export const dashboardSessionSeconds = 8 * 60 * 60;

function signature(payload: string, password: string) {
  return createHmac("sha256", password).update(`hire-right-session-v1:${payload}`).digest("base64url");
}

export function createDashboardSession(password: string) {
  const expires = Math.floor(Date.now() / 1000) + dashboardSessionSeconds;
  const payload = `${expires}.${randomBytes(18).toString("base64url")}`;
  return `${payload}.${signature(payload, password)}`;
}

export function hasDashboardSession(request: Request, password: string) {
  const entry = request.headers.get("Cookie")?.split(";").map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(`${dashboardCookieName}=`));
  const value = entry?.slice(dashboardCookieName.length + 1);
  const match = /^(\d{1,12})\.([A-Za-z0-9_-]{24})\.([A-Za-z0-9_-]{43})$/.exec(value ?? "");
  if (!match || Number(match[1]) <= Math.floor(Date.now() / 1000)) return false;
  return matchesSecret(match[3], signature(`${match[1]}.${match[2]}`, password));
}

export function dashboardCookieOptions(maxAge: number) {
  return { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge };
}
