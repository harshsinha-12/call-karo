import { candidatePatchSchema, type CandidateDetail } from "@/lib/contract";
import { dashboardAuthDisabled } from "@/lib/env";
import { effectiveFlags } from "@/lib/settings";
import { handle, HttpError, json, readJson, requireId } from "@/lib/http";
import { currentSuggestions } from "@/lib/monid";
import { repository, showCandidateCalls, type Repository } from "@/lib/repository";
import { maskTestPhone } from "@/lib/test-calls";

async function candidateDetail(repo: Repository, id: string): Promise<CandidateDetail> {
  const candidate = await repo.getCandidate(id);
  if (!candidate) throw new HttpError(404, "not_found", "Candidate not found.");
  const flags = await effectiveFlags(repo);
  const showEnrichment = !candidate.self_test && (flags.enrichment || flags.demo);
  const [calls, enrichment, resume] = await Promise.all([
    repo.candidateCalls(id), showEnrichment ? repo.getEnrichment(id) : null, repo.getResume(id),
  ]);
  return {
    ...showCandidateCalls(candidate, true), priority: showEnrichment ? candidate.priority : null,
    phone: candidate.self_test ? maskTestPhone(candidate.phone) : candidate.phone,
    calls, resume, enrichment: enrichment ? currentSuggestions(enrichment, candidate) : null,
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
    const candidate = await repo.getCandidate(id);
    if (candidate?.self_test) throw new HttpError(403, "test_profile_only", "Test profiles cannot be edited as applicants.");
    if (dashboardAuthDisabled() && candidate && patch.phone !== undefined && patch.phone !== candidate.phone) {
      throw new HttpError(403, "phone_locked", "Applicant phone numbers cannot be changed while open access is on.");
    }
    if (!await repo.updateCandidate(id, patch)) throw new HttpError(404, "not_found", "Candidate not found.");
    return json(await candidateDetail(repo, id));
  });
}
