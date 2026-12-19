import { effectiveFlags } from "@/lib/settings";
import { handle, HttpError, json, requireId } from "@/lib/http";
import { currentSuggestions, enrichmentSources, fetchEnrichment, monidConfig } from "@/lib/monid";
import { repository } from "@/lib/repository";

export const maxDuration = 40;

export function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const repo = repository();
    if (!(await effectiveFlags(repo)).enrichment) throw new HttpError(404, "enrichment_disabled", "Enrichment is disabled.");
    const id = requireId((await context.params).id);
    const candidate = await repo.getCandidate(id);
    if (!candidate) throw new HttpError(404, "not_found", "Candidate not found.");
    if (candidate.self_test) throw new HttpError(403, "test_profile_only", "Test profiles cannot be enriched.");
    const sources = enrichmentSources(candidate);
    if (!sources.github && !sources.linkedin) {
      throw new HttpError(422, "profile_required", "Add an applicant GitHub or LinkedIn profile URL first.");
    }

    const { key, cap } = monidConfig();
    const reservation = await repo.reserveEnrichment(id, cap, sources);
    if (reservation.status === "cached") return json(currentSuggestions(reservation.enrichment, candidate));
    if (reservation.status === "cap_reached") throw new HttpError(429, "enrichment_cap_reached", "Today's enrichment cap has been reached.");
    if (reservation.status === "in_progress") throw new HttpError(409, "enrichment_in_progress", "Enrichment is already running.");
    if (reservation.status === "profile_changed") throw new HttpError(409, "profile_changed", "The applicant's profile changed. Refresh and try again.");
    try {
      const enrichment = await fetchEnrichment(key, sources, candidate);
      if (!await repo.finishEnrichment(id, reservation.leaseId, enrichment)) {
        throw new HttpError(409, "profile_changed", "The enrichment reservation changed. Refresh and try again.");
      }
      const current = await repo.getCandidate(id);
      return json(currentSuggestions(enrichment, current ?? candidate));
    } catch (error) {
      try {
        await repo.finishEnrichment(id, reservation.leaseId, null);
      } catch {
        console.error("Could not release enrichment reservation");
      }
      throw error;
    }
  });
}
