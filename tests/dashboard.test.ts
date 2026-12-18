import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { proxy } from "@/proxy";

function request(path: string, headers?: Record<string, string>, method = "GET") {
  return new NextRequest(`https://dashboard.example.invalid${path}`, { headers, method });
}

const loginRequest = (passcode: string, origin?: string) => new Request("https://dashboard.example.invalid/api/auth/login", {
  method: "POST", body: JSON.stringify({ passcode }), headers: origin ? { Origin: origin } : {},
});

describe("dashboard sessions", () => {
  const authorization = { Authorization: `Basic ${Buffer.from("hr:fixture-password").toString("base64")}` };
  let testTime = Date.UTC(2026, 11, 18);
  beforeEach(() => {
    vi.stubEnv("DEMO_MODE", "true");
    vi.stubEnv("SUPABASE_URL", undefined);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", undefined);
    vi.stubEnv("VERCEL", undefined);
    vi.stubEnv("DASHBOARD_PASSWORD", "fixture-password");
    testTime += 86400000;
    vi.setSystemTime(testTime);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it("redirects dashboard pages and challenges the dashboard API while accepting Basic scripts", async () => {
    const redirect = await proxy(request("/dashboard/calls?mode=test"));
    expect(redirect.status).toBe(307);
    expect(new URL(redirect.headers.get("Location")!).searchParams.get("next")).toBe("/dashboard/calls?mode=test");
    const response = await proxy(request("/api/candidates"));
    expect(response.status).toBe(401);
    expect(response.headers.has("WWW-Authenticate")).toBe(true);
    expect(await response.json()).toMatchObject({ error: { code: "dashboard_unauthorized" } });
    expect((await proxy(request("/api/settings", authorization))).status).toBe(200);
  });

  it("keeps the landing, login, auth endpoints, assets, and webhook public", async () => {
    vi.stubEnv("DASHBOARD_PASSWORD", undefined);
    for (const path of ["/", "/login", "/api/auth/login", "/api/auth/logout", "/demo/placeholder.wav", "/_next/static/file.js", "/api/webhooks/callkaro"]) {
      expect((await proxy(request(path))).status).toBe(200);
    }
    expect((await proxy(request("/api/webhooks/callkaro-other"))).status).toBe(503);
  });

  it("creates a signed production cookie and clears it on logout", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const response = await login(loginRequest("fixture-password"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ authenticated: true });
    const cookie = response.headers.get("Set-Cookie")!;
    expect(cookie).toMatch(/^hireright_session=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).toMatch(/Max-Age=28800/i);
    const cookieHeader = cookie.split(";")[0];
    expect((await proxy(request("/api/calls", { Cookie: cookieHeader }))).status).toBe(200);
    const tampered = `${cookieHeader.slice(0, -1)}${cookieHeader.endsWith("a") ? "b" : "a"}`;
    expect((await proxy(request("/api/calls", { Cookie: tampered }))).status).toBe(401);
    expect((await proxy(request("/api/candidates", {
      Cookie: cookieHeader, Origin: "https://unrelated.example.invalid",
    }, "POST"))).status).toBe(403);

    const removal = await logout(request("/api/auth/logout", { Cookie: cookieHeader }, "POST"));
    expect(await removal.json()).toEqual({ authenticated: false });
    expect(removal.headers.get("Set-Cookie")).toMatch(/Max-Age=0/i);
    vi.setSystemTime(testTime + 8 * 60 * 60 * 1000);
    expect((await proxy(request("/api/calls", { Cookie: cookieHeader }))).status).toBe(401);
  });

  it("blocks cross-origin login and logout and rate limits login attempts", async () => {
    const other = "https://unrelated.example.invalid";
    expect((await login(loginRequest("fixture-password", other))).status).toBe(403);
    expect((await logout(request("/api/auth/logout", { Origin: other }, "POST"))).status).toBe(403);
    for (let index = 0; index < 5; index += 1) {
      expect((await login(loginRequest("wrong-passcode"))).status).toBe(401);
    }
    const blocked = await login(loginRequest("fixture-password"));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.has("Retry-After")).toBe(true);
    expect((await proxy(request("/api/settings", authorization))).status).toBe(429);
    vi.setSystemTime(testTime + 300000);
    expect((await login(loginRequest("fixture-password"))).status).toBe(200);
  });
});
