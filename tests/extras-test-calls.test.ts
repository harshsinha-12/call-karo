import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST as call } from "@/app/api/candidates/[id]/call/route";
import { POST as create } from "@/app/api/test-profiles/route";
import { GET as listCandidates } from "@/app/api/candidates/route";
import { GET as candidateDetail } from "@/app/api/candidates/[id]/route";
import { GET as listCalls } from "@/app/api/calls/route";
import { parseCallEnded, webhookEnvelopeSchema } from "@/lib/call-ended";
import { candidateDetailSchema } from "@/lib/contract";
import { MemoryRepository, repository } from "@/lib/repository";

vi.mock("@/lib/repository", { spy: true });
const phone = "+919876543210";
const otherPhone = "+919876543211";
const provider = vi.fn<typeof fetch>();
let repo: MemoryRepository;

function request(path: string, body: unknown, key?: string) {
  return new Request(`http://localhost${path}`, {
    method: "POST", body: JSON.stringify(body), headers: key ? { "Idempotency-Key": key } : {},
  });
}

async function profile(destination = phone) {
  const response = await create(request("/api/test-profiles", { phone: destination, name: "Self Tester" }));
  expect(response.status).toBe(201);
  return (await response.json()).candidateId as string;
}

function dial(id: string, body: unknown, key = "attempt") {
  return call(request(`/api/candidates/${id}/call`, body, key), { params: Promise.resolve({ id }) });
}

beforeEach(() => {
  vi.setSystemTime(new Date("2026-12-19T23:58:00Z"));
  vi.stubEnv("DEMO_MODE", "false");
  vi.stubEnv("ALLOW_LIVE_CALLS", "true");
  vi.stubEnv("SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture-key");
  vi.stubEnv("CALLKARO_API_KEY", "fixture-key");
  vi.stubEnv("CALLKARO_AGENT_ID", "fixture-agent");
  vi.stubEnv("TEST_CALL_COUNTRY_CODES", undefined);
  vi.stubEnv("TEST_CALL_DAILY_CAP", "30");
  vi.stubEnv("TEST_PHONE_NUMBER", phone);
  provider.mockReset().mockImplementation(async () => Response.json({ status: "done", call_sid: crypto.randomUUID() }));
  vi.stubGlobal("fetch", provider);
  repo = new MemoryRepository([], []);
  vi.mocked(repository).mockReturnValue(repo);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("keeps test profiles out of applicants and live call history, and uses the tester name", async () => {
  const id = await profile();
  expect(await (await listCandidates(new Request("http://localhost/api/candidates?sort=priority&includeTest=true"))).json()).toEqual([]);
  expect((await dial(id, { mode: "live", confirm: true })).status).toBe(403);
  expect((await dial(id, { mode: "test", consent: true })).status).toBe(200);
  expect(JSON.parse(String(provider.mock.calls[0][1]?.body))).toMatchObject({
    to_number: phone, metadata: { candidate_id: id, name: "Self Tester" },
  });
  for (const mode of ["test", "live"]) {
    const rows = await (await listCalls(new Request(`http://localhost/api/calls?mode=${mode}`))).json();
    if (mode === "test") expect(rows).toMatchObject([{ candidateId: id, mode: "test" }]);
    else expect(rows).toEqual([]);
  }
});

it.each([undefined, otherPhone])("masks a test profile destination %s in candidate responses", async (explicitPhone) => {
  const created = await create(request("/api/test-profiles", { phone: explicitPhone }));
  const { candidateId } = await created.json();
  const context = { params: Promise.resolve({ id: candidateId }) };
  const destination = explicitPhone ?? phone;
  const detail = await (await candidateDetail(new Request("http://localhost"), context)).json();
  expect(candidateDetailSchema.parse(detail)).toMatchObject({ self_test: true, phone: `•••• ${destination.slice(-4)}` });
  expect(JSON.stringify(detail)).not.toContain(destination);
  const list = await listCandidates(new Request("http://localhost/api/candidates?includeTest=true"));
  expect(await list.json()).toEqual([]);

  expect((await dial(candidateId, { mode: "test", consent: true, phone: explicitPhone })).status).toBe(200);
  expect(JSON.parse(String(provider.mock.calls[0][1]?.body)).to_number).toBe(destination);
});

it("rejects missing or false consent, unsupported, malformed and premium test numbers", async () => {
  const id = await profile();
  for (const consent of [undefined, false, "true"]) {
    expect((await dial(id, { mode: "test", phone, consent })).status).toBe(400);
  }
  for (const [number, status, code] of [
    ["9876543210", 400, "invalid_request"],
    ["+12025550199", 422, "test_country_not_allowed"],
    ["+91123", 422, "invalid_test_phone"],
  ] as const) {
    const response = await dial(id, { mode: "test", phone: number, consent: true });
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ error: { code } });
  }
  vi.stubEnv("TEST_CALL_COUNTRY_CODES", "+1, +91");
  const premium = await dial(id, { mode: "test", consent: true, phone: "+19005551234" });
  expect(premium.status).toBe(422);
  expect(await premium.json()).toMatchObject({ error: { code: "invalid_test_phone" } });
  expect(provider).not.toHaveBeenCalled();
});

it.each(["before", "after"])("rings a number saved on a live applicant added %s the test profile", async (order) => {
  const add = () => repo.createCandidate({ phone, name: "Private Applicant", college: "Private College" });
  const earlier = order === "before" ? await add() : null;
  const id = await profile();
  const applicant = earlier ?? await add();
  const response = await dial(id, { mode: "test", phone, consent: true });
  expect(response.status).toBe(200);
  const sent = JSON.parse(String(provider.mock.calls[0][1]?.body));
  expect(sent.to_number).toBe(phone);
  expect(sent.metadata).toMatchObject({ candidate_id: id, name: "Self Tester" });
  expect(JSON.stringify(sent)).not.toContain("Private");
  expect(await repo.candidateCalls(applicant.id)).toEqual([]);
  expect(await repo.updateCandidate(applicant.id, { phone })).toBe(true);
});

it.each(["full", "missing", "late link"])("keeps live and test results apart on a shared number (%s metadata)", async (metadata) => {
  const applicant = await repo.createCandidate({ phone, name: "Applicant" });
  const testerId = await profile();
  const sids = ["live-sid", "test-sid"];
  provider.mockImplementation(async () => Response.json({ status: "done", call_sid: sids.shift() }));
  if (metadata === "late link") vi.spyOn(repo, "settleOutboundCall").mockRejectedValue(new Error("offline"));
  const live = await (await dial(applicant.id, { mode: "live", confirm: true }, "live")).json();
  const test = await (await dial(testerId, { mode: "test", phone, consent: true }, "test")).json();
  for (const [sid, sent, owner] of [["test-sid", test, testerId], ["live-sid", live, applicant.id]] as const) {
    const { call: ended, match } = parseCallEnded(webhookEnvelopeSchema.parse({
      event: "call_ended",
      data: { callSid: sid, transcription: sid,
        ...(metadata === "missing" ? {} : { call_metadata: { app_call_id: sent.callId, candidate_id: owner } }) },
    }));
    await repo.ingestEndedCall(ended, match);
  }
  expect(await repo.candidateCalls(applicant.id)).toMatchObject([{ id: live.callId, mode: "live", transcript: "live-sid" }]);
  expect(await repo.candidateCalls(testerId)).toMatchObject([{ id: test.callId, mode: "test", transcript: "test-sid" }]);
});

it("allows more than three calls to the same number within the global limit and reuses keyed calls", async () => {
  const ids = await Promise.all(Array.from({ length: 4 }, () => profile()));
  const params = { mode: "test", phone, consent: true };
  const results = await Promise.all(ids.map((id) => dial(id, params)));
  expect(results.map((result) => result.status)).toEqual([200, 200, 200, 200]);
  const replay = await dial(ids[0], params);
  expect(await replay.json()).toEqual(await results[0].json());
  expect(provider).toHaveBeenCalledTimes(4);
});

it("limits all test destinations per UTC day and resets the global limit at midnight", async () => {
  vi.stubEnv("TEST_CALL_DAILY_CAP", "1");
  const first = await profile(phone);
  const second = await profile(otherPhone);
  expect((await dial(first, { mode: "test", consent: true, phone })).status).toBe(200);
  const response = await dial(second, { mode: "test", consent: true, phone: otherPhone });
  expect(response.status).toBe(429);
  expect(await response.json()).toMatchObject({ error: { code: "test_daily_limit" } });
  vi.setSystemTime(new Date("2026-12-20T00:00:00Z"));
  expect((await dial(second, { mode: "test", consent: true, phone: otherPhone })).status).toBe(200);
  expect(provider).toHaveBeenCalledTimes(2);
});
