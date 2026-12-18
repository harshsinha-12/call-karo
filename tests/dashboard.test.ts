import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";

function request(path: string, headers?: Record<string, string>, method = "GET") {
  return new NextRequest(`https://dashboard.example.invalid${path}`, { headers, method });
}

describe("dashboard passcode gate", () => {
  const authorization = { Authorization: `Basic ${Buffer.from("hr:fixture-password").toString("base64")}` };
  beforeEach(() => {
    vi.stubEnv("DEMO_MODE", "false");
    vi.stubEnv("SUPABASE_URL", "https://example.invalid");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture-key");
    vi.stubEnv("DASHBOARD_PASSWORD", "fixture-password");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("challenges pages and the dashboard API and accepts the passcode", async () => {
    expect(proxy(request("/")).headers.has("WWW-Authenticate")).toBe(true);
    const response = proxy(request("/api/candidates"));
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: "dashboard_unauthorized" } });
    expect(proxy(request("/api/settings", authorization)).status).toBe(200);
  });

  it("exempts the webhook and demo mode and rejects a missing persistent passcode", () => {
    vi.stubEnv("DASHBOARD_PASSWORD", undefined);
    expect(proxy(request("/api/webhooks/callkaro")).status).toBe(200);
    expect(proxy(request("/api/webhooks/callkaro-other")).status).toBe(503);
    vi.stubEnv("DEMO_MODE", "true");
    expect(proxy(request("/api/settings")).status).toBe(200);
  });

  it("blocks cross-origin writes with cached credentials", () => {
    expect(proxy(request("/api/candidates", {
      ...authorization, Origin: "https://unrelated.example.invalid",
    }, "POST")).status).toBe(403);
    expect(proxy(request("/api/candidates", {
      ...authorization, Origin: "https://dashboard.example.invalid",
    }, "POST")).status).toBe(200);
  });
});
