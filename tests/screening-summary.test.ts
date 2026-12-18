import { expect, it, vi } from "vitest";
import { GET } from "@/app/api/candidates/route";
import { MemoryRepository, repository } from "@/lib/repository";
import { demoCandidates, demoCalls } from "@/lib/seed";

vi.mock("@/lib/repository", { spy: true });

it("retains test calls in history without replacing a screening or changing uncalled status", async () => {
  const [screened, uncalled] = demoCandidates;
  const screening = { ...demoCalls[0], mode: "live" as const };
  const repo = new MemoryRepository([screened, uncalled], [screening]);
  vi.mocked(repository).mockReturnValue(repo);
  const test = await repo.createOutboundCall(screened.id, "test");
  const onlyTest = await repo.createOutboundCall(uncalled.id, "test");

  expect((await repo.candidateCalls(screened.id)).map((call) => call.id)).toContain(test.id);
  expect((await repo.candidateCalls(uncalled.id)).map((call) => call.id)).toContain(onlyTest.id);
  expect((await repo.getCandidate(screened.id))?.latestCall).toMatchObject({
    id: screening.id, technical_score: screening.post_call?.technical_score,
  });
  const response = await GET(new Request("http://localhost/api/candidates?status=uncalled"));
  expect(await response.json()).toEqual([expect.objectContaining({ id: uncalled.id, latestCall: null })]);
});
