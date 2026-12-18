import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/webhooks/callkaro/route";
import { parseCallEnded, webhookEnvelopeSchema } from "@/lib/call-ended";
import { MemoryRepository } from "@/lib/repository";
import fixture from "./fixtures/call-ended.json";

vi.mock("@/lib/repository", { spy: true });
import { repository } from "@/lib/repository";

const payload = webhookEnvelopeSchema.parse(fixture);
const candidate = fixture.data.call_metadata.candidate_id;

describe("call ended webhook", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("maps the fixture, including detail fallback, and keeps the original post_call", () => {
    const { call, match } = parseCallEnded(payload);
    expect(call.post_call).toMatchObject({
      call_outcome: "completed", technical_score: 4, interview_completed: true,
      graduation_year: 2024, language_used: "hinglish",
    });
    expect(match.candidateId).toBe(candidate);
    expect(call.raw_post_call).toEqual(fixture.data.post_call);
  });

  it("authenticates, acknowledges and stores one call for retries", async () => {
    const repo = new MemoryRepository();
    vi.mocked(repository).mockReturnValue(repo);
    vi.stubEnv("CALLKARO_WEBHOOK_SECRET", "fixture-secret");
    const request = (secret: string) => new Request("http://localhost/api/webhooks/callkaro", {
      method: "POST", headers: { "X-CallKaro-Webhook-Secret": secret }, body: JSON.stringify(fixture),
    });
    expect((await POST(request("wrong-secret"))).status).toBe(401);
    const responses = await Promise.all([POST(request("fixture-secret")), POST(request("fixture-secret"))]);
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect((await repo.candidateCalls(candidate)).filter((call) => call.callkaro_call_sid === payload.data.callSid))
      .toEqual([expect.objectContaining({ transcript: fixture.data.transcription, recordingUrl: fixture.data.recordingUrl })]);
  });

  it("preserves the outbound ID when the webhook wins the response race without metadata", async () => {
    const repo = new MemoryRepository();
    const pending = await repo.createOutboundCall(candidate, "test");
    const { call } = parseCallEnded(payload);
    await repo.ingestEndedCall(call, { callId: null, candidateId: null });
    expect(await repo.settleOutboundCall(pending.id, call.callkaro_call_sid, "queued")).toBe("ended");
    expect(await repo.getCall(pending.id)).toMatchObject({ candidate_id: candidate, transcript: call.transcript });
    expect(await repo.ingestEndedCall(call, { callId: null, candidateId: null }))
      .toEqual({ id: pending.id, firstDelivery: false });
  });
});
