import { beforeEach, expect, it, vi } from "vitest";
import { GET as listCalls } from "@/app/api/calls/route";
import { PATCH } from "@/app/api/candidates/[id]/route";
import { callListItemSchema } from "@/lib/contract";
import { enrichmentSources } from "@/lib/monid";
import { MemoryRepository, repository } from "@/lib/repository";
import { demoCalls, demoCandidates } from "@/lib/seed";

vi.mock("@/lib/repository", { spy: true });

const candidate = { ...demoCandidates[0], github_url: "https://github.com/fictional-applicant" };
const context = { params: Promise.resolve({ id: candidate.id }) };
const patchCandidate = (body: unknown, selected = context) => PATCH(
  new Request(`http://localhost/api/candidates/${candidate.id}`, { method: "PATCH", body: JSON.stringify(body) }),
  selected,
);

let repo: MemoryRepository;
beforeEach(() => {
  repo = new MemoryRepository([candidate], [
    demoCalls[0], { ...demoCalls[1], candidate_id: null, mode: null },
    { ...demoCalls[demoCalls.length - 1], candidate_id: candidate.id },
  ]);
  vi.mocked(repository).mockReturnValue(repo);
});

it("lists lean call summaries with candidate name and filters by mode", async () => {
  const all = await listCalls(new Request("http://localhost/api/calls"));
  expect(all.status).toBe(200);
  const rows = (await all.json() as unknown[]).map((row) => callListItemSchema.parse(row));
  expect(rows.map((call) => call.mode)).toEqual(["test", null, "live"]);
  expect(rows[0]).toMatchObject({
    candidateId: candidate.id, candidateName: candidate.name, mode: "test", outcome: "completed",
    technical_score: expect.any(Number), communication_score: expect.any(Number),
    judge_score: expect.any(Number), judge_communication_score: expect.any(Number), createdAt: expect.any(String),
  });
  expect(rows[1]).toMatchObject({ candidateId: null, candidateName: null });
  expect(await (await listCalls(new Request("http://localhost/api/calls?mode=test"))).json()).toEqual([rows[0]]);
  expect(await (await listCalls(new Request("http://localhost/api/calls?mode=live"))).json()).toEqual([rows[2]]);
  expect((await listCalls(new Request("http://localhost/api/calls?mode=unknown"))).status).toBe(400);
});

it("patches only supplied fields, returns detail and keeps call history", async () => {
  const response = await patchCandidate({ city: null, college: "Example University" });
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    id: candidate.id, name: candidate.name, college: "Example University", city: null, phone: candidate.phone,
    calls: [expect.objectContaining({ mode: "test" }), expect.objectContaining({ mode: "live" })],
  });
  expect((await patchCandidate({ phone: null })).status).toBe(400);
  expect((await patchCandidate({ id: demoCandidates[1].id })).status).toBe(400);
  expect((await patchCandidate({})).status).toBe(400);
  expect((await patchCandidate({ name: "Fixture" }, { params: Promise.resolve({ id: demoCandidates[1].id }) })).status).toBe(404);
});

it("revokes enrichment reservations when a profile URL changes", async () => {
  const lease = await repo.reserveEnrichment(candidate.id, 3, enrichmentSources(candidate));
  expect(lease.status).toBe("reserved");
  if (lease.status !== "reserved") throw new Error("Expected a lease");
  expect((await patchCandidate({ github_url: null })).status).toBe(200);
  expect(await repo.finishEnrichment(candidate.id, lease.leaseId, null)).toBe(false);
  expect(await repo.reserveEnrichment(candidate.id, 3, enrichmentSources(candidate))).toEqual({ status: "profile_changed" });
});
