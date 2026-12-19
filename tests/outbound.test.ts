import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/candidates/[id]/call/route";
import { MemoryRepository, repository } from "@/lib/repository";
import { demoCandidates } from "@/lib/seed";
import { parseCallEnded, webhookEnvelopeSchema } from "@/lib/call-ended";
import fixture from "./fixtures/call-ended.json";

vi.mock("@/lib/repository", { spy: true });

const candidate = demoCandidates[1];
const testPhone = "+12025550199";
const outbound = vi.fn<typeof fetch>();

function submit(mode: "test" | "live", confirm?: boolean, key?: string) {
  const request = new Request(`http://localhost/api/candidates/${candidate.id}/call`, {
    method: "POST", body: JSON.stringify({ mode, confirm, ...(mode === "test" ? { consent: true, name: "Tester" } : {}) }), headers: key ? { "Idempotency-Key": key } : {},
  });
  return POST(request, { params: Promise.resolve({ id: candidate.id }) });
}

describe("outbound call safeguards", () => {
  let repo: MemoryRepository;
  beforeEach(() => {
    vi.setSystemTime(new Date("2026-12-18T00:00:05Z"));
    vi.stubEnv("DEMO_MODE", "false");
    vi.stubEnv("SUPABASE_URL", "https://example.invalid");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture-key");
    vi.stubEnv("ALLOW_LIVE_CALLS", "false");
    vi.stubEnv("CALLKARO_API_KEY", "fixture-key");
    vi.stubEnv("CALLKARO_AGENT_ID", "fixture-agent");
    vi.stubEnv("TEST_PHONE_NUMBER", testPhone);
    vi.stubEnv("TEST_CALL_COUNTRY_CODES", "+1");
    vi.stubEnv("TEST_CALL_DAILY_CAP", undefined);
    outbound.mockReset();
    vi.stubGlobal("fetch", outbound);
    repo = new MemoryRepository();
    vi.mocked(repository).mockReturnValue(repo);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("uses the default test number, stores consent, and sends tester-only metadata with the documented API fields", async () => {
    outbound.mockResolvedValueOnce(Response.json({ status: "done", call_sid: "fixture-sid" }));
    const response = await submit("test");
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result).toEqual({ callId: expect.any(String), status: "queued" });
    const [url, init] = outbound.mock.calls[0];
    expect(url).toBe("https://api.callkaro.ai/call/outbound");
    expect(init?.headers).toMatchObject({ "X-API-KEY": "fixture-key" });
    expect(JSON.parse(String(init?.body))).toEqual({
      agent_id: "fixture-agent", to_number: testPhone,
      metadata: {
        name: "Tester", resume_summary: "No resume on file.", resume_probes: "none",
        app_call_id: result.callId, candidate_id: candidate.id,
      },
    });
    expect(await repo.getCall(result.callId)).toMatchObject({ mode: "test", callkaro_call_sid: "fixture-sid",
      test_consent: true, test_consent_at: "2026-12-18T00:00:05.000Z" });
  });

  it("rejects missing or invalid test destinations before calling", async () => {
    for (const number of [undefined, "5550199"]) {
      vi.stubEnv("TEST_PHONE_NUMBER", number);
      expect((await submit("test")).status).toBe(503);
    }
    expect(outbound).not.toHaveBeenCalled();
  });

  it("rings the applicant's own number as a test without changing their screening summary", async () => {
    vi.stubEnv("TEST_PHONE_NUMBER", candidate.phone);
    const before = await repo.getCandidate(candidate.id);
    outbound.mockResolvedValueOnce(Response.json({ status: "done", call_sid: "own-number" }));
    const response = await submit("test");
    expect(response.status).toBe(200);
    const { callId } = await response.json();
    expect(JSON.parse(String(outbound.mock.calls[0][1]?.body)).to_number).toBe(candidate.phone);
    expect(await repo.getCall(callId)).toMatchObject({ mode: "test" });
    const after = await repo.getCandidate(candidate.id);
    expect(after).toEqual({ ...before, latestTestCall: expect.objectContaining({ id: callId, mode: "test" }) });
  });

  it("requires both live confirmations and supports the alternate provider response", async () => {
    expect((await submit("live", true)).status).toBe(403);
    vi.stubEnv("ALLOW_LIVE_CALLS", "true");
    expect((await submit("live")).status).toBe(403);
    expect((await submit("live", false)).status).toBe(403);
    expect(outbound).not.toHaveBeenCalled();

    outbound.mockResolvedValueOnce(Response.json({ status: "success", call_id: "other-fixture-sid" }));
    const response = await submit("live", true);
    expect(response.status).toBe(200);
    expect(JSON.parse(String(outbound.mock.calls[0][1]?.body)).to_number).toBe(candidate.phone);
    const { callId } = await response.json();
    expect(await repo.getCall(callId)).toMatchObject({ mode: "live", callkaro_call_sid: "other-fixture-sid" });
  });

  it("simulates in demo mode even with provider keys and rate limits repeated requests", async () => {
    vi.stubEnv("DEMO_MODE", "true");
    vi.stubEnv("TEST_PHONE_NUMBER", undefined);
    vi.stubEnv("ALLOW_LIVE_CALLS", "true");
    expect((await submit("live", true)).status).toBe(403);
    expect((await submit("test", undefined, "first")).status).toBe(200);
    expect((await submit("test", undefined, "first")).status).toBe(200);
    expect((await submit("test", undefined, "second")).status).toBe(200);
    expect((await submit("test", undefined, "third")).status).toBe(429);
    expect(outbound).not.toHaveBeenCalled();
  });

  it("requires reconfirmation if an edit changes the phone before reserving", async () => {
    vi.stubEnv("ALLOW_LIVE_CALLS", "true");
    const correctedPhone = "+12025550198";
    const earlierCalls = await repo.candidateCalls(candidate.id);
    const reserve = repo.beginOutboundCall.bind(repo);
    vi.spyOn(repo, "beginOutboundCall").mockImplementationOnce(async (...args) => {
      await repo.updateCandidate(candidate.id, { phone: correctedPhone });
      return reserve(...args);
    });

    const conflict = await submit("live", true, "edited-applicant");
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toMatchObject({ error: { code: "phone_changed" } });
    expect(await repo.candidateCalls(candidate.id)).toEqual(earlierCalls);
    expect(outbound).not.toHaveBeenCalled();

    outbound.mockResolvedValueOnce(Response.json({ status: "done", call_sid: "confirmed-phone" }));
    expect((await submit("live", true, "edited-applicant")).status).toBe(200);
    expect(JSON.parse(String(outbound.mock.calls[0][1]?.body)).to_number).toBe(correctedPhone);
  });

  it("keeps an existing test replay after a phone edit makes the numbers match", async () => {
    outbound.mockResolvedValueOnce(Response.json({ status: "done", call_sid: "original-test" }));
    const first = await (await submit("test", undefined, "existing-test")).json();
    await repo.updateCandidate(candidate.id, { phone: testPhone });
    const replay = await submit("test", undefined, "existing-test");
    expect(replay.status).toBe(200);
    expect(await replay.json()).toEqual(first);
    outbound.mockResolvedValueOnce(Response.json({ status: "done", call_sid: "fresh-test" }));
    expect((await submit("test", undefined, "fresh-test")).status).toBe(200);
    expect(outbound).toHaveBeenCalledTimes(2);
  });

  it("returns the pending call ID after provider acceptance when linking times out", async () => {
    vi.stubEnv("ALLOW_LIVE_CALLS", "true");
    outbound.mockResolvedValueOnce(Response.json({ status: "done", call_sid: fixture.data.callSid }));
    vi.spyOn(repo, "settleOutboundCall").mockRejectedValueOnce(new Error("fixture database timeout"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await submit("live", true);
      expect(response.status).toBe(202);
      const { callId, status } = await response.json();
      expect(status).toBe("pending");
      expect(await repo.getCall(callId)).toMatchObject({ status: "pending", callkaro_call_sid: null });
      const retry = await submit("live", true);
      expect(retry.status).toBe(202);
      expect(await retry.json()).toEqual({ callId, status: "pending" });
      expect(outbound).toHaveBeenCalledTimes(1);
      const metadata = JSON.parse(String(outbound.mock.calls[0][1]?.body)).metadata;
      const { call, match } = parseCallEnded(webhookEnvelopeSchema.parse({
        ...fixture, data: { ...fixture.data, call_metadata: metadata },
      }));
      expect(await repo.ingestEndedCall(call, match)).toEqual({ id: callId, firstDelivery: true });
      expect(await repo.getCall(callId)).toMatchObject({ status: "ended", callkaro_call_sid: fixture.data.callSid });
      const afterWebhook = await submit("live", true);
      expect(await afterWebhook.json()).toEqual({ callId, status: "ended" });
      expect(outbound).toHaveBeenCalledTimes(1);
    } finally {
      log.mockRestore();
    }
  });

  it("reuses an explicitly keyed call across concurrent requests and after it ends", async () => {
    outbound.mockResolvedValueOnce(Response.json({ status: "done", call_sid: fixture.data.callSid }));
    const responses = await Promise.all([submit("test", undefined, "action-1"), submit("test", undefined, "action-1")]);
    const results = await Promise.all(responses.map((response) => response.json()));
    expect(responses.every((response) => response.ok)).toBe(true);
    expect(results[0].callId).toBe(results[1].callId);
    expect(outbound).toHaveBeenCalledTimes(1);
    const { call, match } = parseCallEnded(webhookEnvelopeSchema.parse(fixture));
    await repo.ingestEndedCall(call, match);
    vi.setSystemTime(new Date("2026-12-19T00:00:00Z"));
    expect(await (await submit("test", undefined, "action-1")).json()).toEqual({
      callId: results[0].callId, status: "ended",
    });
    expect(outbound).toHaveBeenCalledTimes(1);
  });

  it("records failures without automatically retrying ambiguous provider results", async () => {
    outbound.mockResolvedValueOnce(Response.json({ status: "error" }, { status: 400 }));
    outbound.mockRejectedValueOnce(new Error("fixture timeout"));
    expect((await submit("test")).status).toBe(502);
    expect((await submit("test")).status).toBe(502);
    const modes = (await repo.candidateCalls(candidate.id)).filter((call) => call.created_at.startsWith("2026-12-18"));
    expect(modes.map((call) => call.status).sort()).toEqual(["failed", "pending"]);
    expect(outbound).toHaveBeenCalledTimes(2);
  });
});
