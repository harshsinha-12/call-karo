import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as call } from "@/app/api/candidates/[id]/call/route";
import { PATCH as edit } from "@/app/api/candidates/[id]/route";
import { featureFlags } from "@/lib/env";
import { MemoryRepository, repository } from "@/lib/repository";
import { proxy } from "@/proxy";

vi.mock("@/lib/repository", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/repository")>(), repository: vi.fn(),
}));

const base = "https://dashboard.example.invalid";
const request = (path: string, method = "GET", headers?: Record<string, string>) => new NextRequest(`${base}${path}`, { method, headers });
const json = (path: string, method: string, body: unknown) => new Request(`${base}${path}`, { method, body: JSON.stringify(body) });

describe("DASHBOARD_AUTH_DISABLED", () => {
  const outbound = vi.fn<typeof fetch>();
  let repo: MemoryRepository;
  beforeEach(() => {
    vi.stubEnv("DEMO_MODE", "false");
    vi.stubEnv("SUPABASE_URL", "https://example.invalid");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture-key");
    vi.stubEnv("ALLOW_LIVE_CALLS", "true");
    vi.stubEnv("CALLKARO_API_KEY", "fixture-key");
    vi.stubEnv("CALLKARO_AGENT_ID", "fixture-agent");
    vi.stubEnv("DASHBOARD_PASSWORD", undefined);
    vi.stubEnv("DASHBOARD_AUTH_DISABLED", "true");
    outbound.mockReset();
    vi.stubGlobal("fetch", outbound);
    repo = new MemoryRepository();
    vi.mocked(repository).mockReturnValue(repo);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  async function submit(body: Record<string, unknown>) {
    const [{ id }] = await repo.listCandidates();
    return call(json(`/api/candidates/${id}/call`, "POST", body), { params: Promise.resolve({ id }) });
  }

  it("opens pages and APIs, skips the login page, and keeps the origin check", async () => {
    for (const path of ["/dashboard", "/api/candidates"]) expect((await proxy(request(path))).status).toBe(200);
    expect((await proxy(request("/api/settings", "PATCH"))).status).toBe(200);
    expect((await proxy(request("/api/settings", "PATCH", { Origin: "https://unrelated.example.invalid" }))).status).toBe(403);
    expect((await login(json("/api/auth/login", "POST", { passcode: "anything" }))).status).toBe(200);
    expect((await proxy(request("/login?next=/dashboard/calls"))).headers.get("Location")).toBe(`${base}/dashboard/calls`);
    expect((await proxy(request("/login?next=https://unrelated.example.invalid"))).headers.get("Location")).toBe(`${base}/dashboard`);
  });

  it("allows a confirmed live call when live calls are enabled", async () => {
    outbound.mockResolvedValue(Response.json({ status: "done", call_sid: "fixture-sid" }));
    expect(featureFlags().liveCalls).toBe(true);
    const live = await submit({ mode: "live", confirm: true });
    expect(live.status).toBe(200);
    expect(await live.json()).toMatchObject({ status: "queued" });
    expect(outbound).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["true", {}],
    ["false", { confirm: true }],
  ])("refuses a live call when ALLOW_LIVE_CALLS is %s and the body is %j", async (allowed, body) => {
    vi.stubEnv("ALLOW_LIVE_CALLS", allowed);
    const live = await submit({ mode: "live", ...body });
    expect(live.status).toBe(403);
    expect(await live.json()).toMatchObject({ error: { code: "live_call_forbidden" } });
    expect(outbound).not.toHaveBeenCalled();
  });

  it("refuses test calls to saved applicant numbers and applicant phone edits", async () => {
    const [{ id, phone }] = await repo.listCandidates();
    vi.stubEnv("TEST_CALL_COUNTRY_CODES", "+91,+1");
    vi.spyOn(repo, "listCandidates").mockResolvedValueOnce([{ ...(await repo.getCandidate(id))!, phone: "+12025550123" }]);
    const test = await call(json(`/api/candidates/${id}/call`, "POST", { mode: "test", consent: true, phone: "+12025550123" }), { params: Promise.resolve({ id }) });
    expect(await test.json()).toMatchObject({ error: { code: "applicant_number_forbidden" } });

    const patched = await edit(json(`/api/candidates/${id}`, "PATCH", { phone: "+12025550199" }), { params: Promise.resolve({ id }) });
    expect(patched.status).toBe(403);
    expect((await repo.getCandidate(id))!.phone).toBe(phone);
    expect(outbound).not.toHaveBeenCalled();
  });

  it.each([undefined, "", "false", "TRUE", "1", " true"])("stays closed when the switch is %j", async (value) => {
    vi.stubEnv("DASHBOARD_AUTH_DISABLED", value);
    expect(featureFlags().liveCalls).toBe(true);
    expect((await proxy(request("/api/candidates"))).status).toBe(503);
    expect((await proxy(request("/login"))).status).toBe(200);
    expect((await login(json("/api/auth/login", "POST", { passcode: "anything" }))).status).toBe(503);
    vi.stubEnv("DASHBOARD_PASSWORD", "fixture-password");
    expect((await proxy(request("/api/candidates"))).status).toBe(401);
  });
});
