import { candidatePatchSchema, type CandidateDetail } from "@/lib/contract";
import { featureFlags } from "@/lib/env";
import { handle, HttpError, json, readJson, requireId } from "@/lib/http";
import { currentSuggestions } from "@/lib/monid";
import { repository, showCandidateCalls, type Repository } from "@/lib/repository";

async function candidateDetail(repo: Repository, id: string): Promise<CandidateDetail> {
  const candidate = await repo.getCandidate(id);
  if (!candidate) throw new HttpError(404, "not_found", "Candidate not found.");
  const flags = featureFlags();
  const showEnrichment = flags.enrichment || flags.demo;
  const [calls, enrichment] = await Promise.all([
    repo.candidateCalls(id), showEnrichment ? repo.getEnrichment(id) : null,
  ]);
  return {
    ...showCandidateCalls(candidate, true), priority: showEnrichment ? candidate.priority : null,
    calls, enrichment: enrichment ? currentSuggestions(enrichment, candidate) : null,
  };
}

export function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => json(await candidateDetail(repository(), requireId((await context.params).id))));
}

export function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const id = requireId((await context.params).id);
    const patch = candidatePatchSchema.parse(await readJson(request));
    const repo = repository();
    if (!await repo.updateCandidate(id, patch)) throw new HttpError(404, "not_found", "Candidate not found.");
    return json(await candidateDetail(repo, id));
  });
}
