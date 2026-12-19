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
    vi.stubEnv("DASHBOARD_TRUSTED_CLIENT_IP_HEADER", undefined);
    vi.stubEnv("TRUST_PROXY", undefined);
    testTime += 86400000;
    vi.setSystemTime(testTime);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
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
    for (const path of ["/api/settings", "/api/test-profiles", "/api/candidates/id/resume", "/api/auth/logout"]) {
      expect((await proxy(request(path, {}, "POST"))).status).toBe(401);
      expect((await proxy(request(path, authorization, "POST"))).status).toBe(200);
    }
  });

  it("keeps the landing, login, assets, and webhook public", async () => {
    vi.stubEnv("DASHBOARD_PASSWORD", undefined);
    for (const path of ["/", "/login", "/api/auth/login", "/demo/placeholder.wav", "/_next/static/file.js", "/api/webhooks/callkaro"]) {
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
    const untrustedLogin = (passcode: string, client: number) => new Request("https://dashboard.example.invalid/api/auth/login", {
      method: "POST", body: JSON.stringify({ passcode }), headers: {
        "X-Forwarded-For": `192.0.2.${client}`, "X-Vercel-Forwarded-For": `192.0.2.${client}`,
      },
    });
    for (let index = 0; index < 5; index += 1) {
      expect((await login(untrustedLogin("wrong-passcode", index + 1))).status).toBe(401);
    }
    const blocked = await login(untrustedLogin("fixture-password", 22));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.has("Retry-After")).toBe(true);
    expect((await proxy(request("/api/settings", authorization))).status).toBe(429);
    vi.setSystemTime(testTime + 300000);
    expect((await login(loginRequest("fixture-password"))).status).toBe(200);
  });

  it("isolates trusted X-Forwarded-For clients in the shared Supabase login budget", async () => {
    vi.stubEnv("TRUST_PROXY", "true");
    vi.stubEnv("SUPABASE_URL", "https://example.invalid");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture-key");
    const counters = new Map<string, number>();
    const supabase = vi.fn<typeof fetch>(async (_url, init) => {
      const { target_key: key, consume, fallback_key: fallback } = JSON.parse(String(init?.body));
      expect(fallback).toBeNull();
      const count = counters.get(key) ?? 0;
      if (count >= 5) return Response.json(false);
      if (consume) counters.set(key, count + 1);
      return Response.json(true);
    });
    vi.stubGlobal("fetch", supabase);

    const trustedLogin = (ip: string, passcode: string) => new Request("https://dashboard.example.invalid/api/auth/login", {
      method: "POST", body: JSON.stringify({ passcode }), headers: { "X-Forwarded-For": ip },
    });
    for (let index = 0; index < 5; index += 1) {
      expect((await login(trustedLogin("192.0.2.1", "wrong-passcode"))).status).toBe(401);
    }
    expect((await login(trustedLogin("192.0.2.1", "fixture-password"))).status).toBe(429);
    expect((await login(trustedLogin("2001:db8::2", "fixture-password"))).status).toBe(200);
    expect([...counters.values()]).toEqual([5, 1]);
    expect(supabase).toHaveBeenCalledTimes(7);
  });


  it("ignores X-Forwarded-For even if selected as the header until TRUST_PROXY is enabled", async () => {
    vi.stubEnv("DASHBOARD_TRUSTED_CLIENT_IP_HEADER", "X-Forwarded-For");
    const attempt = (ip: string, agent: string, passcode: string) => login(new Request(
      "https://dashboard.example.invalid/api/auth/login",
      { method: "POST", body: JSON.stringify({ passcode }), headers: { "X-Forwarded-For": ip, "User-Agent": agent } },
    ));
    for (let index = 1; index <= 5; index += 1) {
      expect((await attempt(`192.0.2.${index}`, "first-agent", "wrong-passcode")).status).toBe(401);
    }
    expect((await attempt("192.0.2.20", "first-agent", "fixture-password")).status).toBe(429);
    expect((await attempt("192.0.2.20", "second-agent", "fixture-password")).status).toBe(200);
  });

  it("uses a server-provided socket address before falling back to the user agent", async () => {
    function socketLogin(ip: string, passcode: string) {
      const request = loginRequest(passcode);
      Object.defineProperty(request, "socket", { value: { remoteAddress: ip } });
      return login(request);
    }
    for (let index = 0; index < 5; index += 1) {
      expect((await socketLogin("192.0.2.1", "wrong-passcode")).status).toBe(401);
    }
    expect((await socketLogin("192.0.2.1", "fixture-password")).status).toBe(429);
    expect((await socketLogin("192.0.2.2", "fixture-password")).status).toBe(200);
  });

  it("caps aggregate attempts without an address across different user agents", async () => {
    const attempt = (agent: string, passcode: string) => login(new Request(
      "https://dashboard.example.invalid/api/auth/login",
      { method: "POST", body: JSON.stringify({ passcode }), headers: { "User-Agent": agent } },
    ));
    for (let index = 0; index < 30; index += 1) {
      expect((await attempt(`fixture-agent-${index}`, "wrong-passcode")).status).toBe(401);
    }
    expect((await attempt("fresh-agent", "fixture-password")).status).toBe(429);
  });

});
