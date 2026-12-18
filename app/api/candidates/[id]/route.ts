import type { CandidateDetail } from "@/lib/contract";
import { featureFlags } from "@/lib/env";
import { handle, HttpError, json, requireId } from "@/lib/http";
import { repository, showCandidateCalls } from "@/lib/repository";

export function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const id = requireId((await context.params).id);
    const repo = repository();
    const candidate = await repo.getCandidate(id);
    if (!candidate) throw new HttpError(404, "not_found", "Candidate not found.");
    const flags = featureFlags();
    const showEnrichment = flags.enrichment || flags.demo;
    const [calls, enrichment] = await Promise.all([
      repo.candidateCalls(id), showEnrichment ? repo.getEnrichment(id) : null,
    ]);
    return json<CandidateDetail>({ ...showCandidateCalls(candidate, true), priority: showEnrichment ? candidate.priority : null, calls, enrichment });
  });
}
