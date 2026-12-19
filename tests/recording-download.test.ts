import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/calls/[id]/recording/route";
import { recordingDisposition, recordingSource } from "@/lib/recording";

const getCall = vi.fn();
const getCandidate = vi.fn();
vi.mock("@/lib/repository", () => ({ repository: () => ({ getCall, getCandidate }) }));

const id = "11111111-1111-4111-8111-111111111111";
const url = "https://callcenterthink.blob.core.windows.net/fixtures/recording.mp3";
const call = { id, candidate_id: "c", mode: "live", created_at: "2026-12-18T20:00:00Z", recordingUrl: url };
const upstream = vi.fn<typeof fetch>();
const authorization = `Basic ${Buffer.from("hr:fixture-password").toString("base64")}`;
const download = (headers: Record<string, string> = { Authorization: authorization }, callId = id) =>
  GET(new Request(`https://dashboard.example.invalid/api/calls/${callId}/recording?url=https://evil.example.invalid/x`, { headers }),
    { params: Promise.resolve({ id: callId }) });

beforeEach(() => {
  vi.stubEnv("DASHBOARD_PASSWORD", "fixture-password");
  vi.stubEnv("SUPABASE_URL", undefined);
  vi.stubEnv("DEMO_MODE", "true");
  vi.stubGlobal("fetch", upstream);
  getCall.mockResolvedValue(call);
  getCandidate.mockResolvedValue({ name: "Asha Rao" });
  upstream.mockImplementation(async () => new Response("audio-bytes", { headers: { "Content-Type": "audio/mpeg", "Content-Length": "11" } }));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

describe("recording download", () => {
  it("streams the stored URL as a named attachment without following redirects", async () => {
    const response = await download();
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("audio-bytes");
    expect(response.headers.get("Content-Type")).toBe("audio/mpeg");
    expect(response.headers.get("Content-Length")).toBe("11");
    expect(response.headers.get("Content-Disposition")).toContain('filename="Asha-Rao_2026-12-19_live.mp3"');
    expect(String(upstream.mock.calls[0][0])).toBe(url);
    expect(upstream.mock.calls[0][1]?.redirect).toBe("manual");
  });

  it("requires dashboard auth", async () => {
    expect((await download({})).status).toBe(401);
    expect(getCall).not.toHaveBeenCalled();
    expect(upstream).not.toHaveBeenCalled();
  });

  it("says when there is no call or no recording", async () => {
    getCall.mockResolvedValueOnce(null);
    expect((await download()).status).toBe(404);
    getCall.mockResolvedValueOnce({ ...call, recordingUrl: null });
    const response = await download();
    expect(await response.json()).toMatchObject({ error: { code: "no_recording" } });
    expect((await download(undefined, "not-a-uuid")).status).toBe(404);
  });

  it("never fetches other hosts or schemes", async () => {
    for (const bad of [
      "http://callcenterthink.blob.core.windows.net/a.mp3", "https://evil.blob.core.windows.net/a.mp3",
      "https://callcenterthink.blob.core.windows.net.evil.example/a.mp3", "https://u:p@callcenterthink.blob.core.windows.net/a.mp3",
      "https://callcenterthink.blob.core.windows.net:8443/a.mp3", "https://169.254.169.254/latest", "/etc/passwd",
    ]) {
      expect(recordingSource(bad)).toBeNull();
      getCall.mockResolvedValueOnce({ ...call, recordingUrl: bad });
      expect((await download()).status).toBe(422);
    }
    expect(upstream).not.toHaveBeenCalled();
  });

  it("does not save redirects or error pages as audio", async () => {
    for (const reply of [
      new Response(null, { status: 302, headers: { Location: "https://evil.example.invalid" } }),
      new Response("gone", { status: 404 }),
      new Response("<html>", { headers: { "Content-Type": "text/html" } }),
    ]) {
      upstream.mockResolvedValueOnce(reply);
      expect((await download()).status).toBe(502);
    }
  });

  it("sends very large files to the source", async () => {
    upstream.mockResolvedValueOnce(new Response("x", { headers: { "Content-Type": "audio/mpeg", "Content-Length": String(200 * 1024 * 1024) } }));
    const response = await download();
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe(url);
  });

  it("serves the demo tone", async () => {
    getCall.mockResolvedValueOnce({ ...call, mode: "test", recordingUrl: "/demo/placeholder.wav" });
    const response = await download();
    expect(response.headers.get("Content-Disposition")).toContain("_test.wav");
    expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(44);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("keeps non-Latin names and strips header injection", () => {
    const value = recordingDisposition({ mode: null, created_at: call.created_at }, "आशा \"\r\nX: y", "mp3");
    expect(value).not.toMatch(/[\r\n]/);
    expect(value).toContain(`filename*=UTF-8''${encodeURIComponent("आशा-X-y_2026-12-19_unclassified.mp3")}`);
  });
});
