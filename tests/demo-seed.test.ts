import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { callSchema, enrichmentSchema } from "@/lib/contract";
import { MemoryRepository } from "@/lib/repository";
import { demoCalls, demoCandidates, demoEnrichments } from "@/lib/seed";

it("includes working demo evidence, recorded placeholders, call priority, and a test call", async () => {
  const interviewed = demoCalls.filter((call) => call.judge);
  expect(interviewed.filter((call) => call.judge?.agreement === "needs_review")).toHaveLength(1);
  expect(interviewed.filter((call) => call.mode === "test")).toHaveLength(1);
  for (const call of interviewed) {
    expect(callSchema.parse(call)).toMatchObject({
      recordingUrl: "/demo/placeholder.wav",
      post_call: {
        communication_score: expect.any(Number), project_ownership: expect.any(String), notice_period: expect.any(String),
      },
      judge: { evidence: [
        expect.objectContaining({ agent_score: expect.any(Number), judge_score: expect.any(Number), quote: expect.any(String) }),
        expect.objectContaining({ agent_score: expect.any(Number), judge_score: expect.any(Number) }),
      ] },
    });
  }

  const repo = new MemoryRepository();
  expect(demoEnrichments.map((enrichment) => enrichmentSchema.parse(enrichment))).toHaveLength(interviewed.length);
  const candidate = await repo.getCandidate(interviewed[0].candidate_id!);
  expect(candidate?.priority).toMatchObject({ score: expect.any(Number), reasons: expect.arrayContaining([expect.any(String)]) });
  const tone = await readFile(new URL("../public/demo/placeholder.wav", import.meta.url));
  expect(tone.subarray(0, 4).toString()).toBe("RIFF");
  expect(tone.subarray(8, 12).toString()).toBe("WAVE");
});

it("uses the same reserved fictional LinkedIn URL for the candidate and seed enrichment", () => {
  for (const candidate of demoCandidates) {
    expect(candidate.linkedin_url).toMatch(/^https:\/\/example\.invalid\/in\/fictional-demo-\d+$/);
  }
  for (const enrichment of demoEnrichments) {
    expect(enrichment.linkedin?.profile_url).toBe(
      demoCandidates.find((candidate) => candidate.id === enrichment.candidate_id)?.linkedin_url,
    );
  }
});
