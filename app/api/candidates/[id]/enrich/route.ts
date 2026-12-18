import { featureFlags } from "@/lib/env";
import { handle, HttpError, json, requireId } from "@/lib/http";
import { fetchEnrichment, githubUsername, monidConfig } from "@/lib/monid";
import { repository } from "@/lib/repository";

export const maxDuration = 40;

export function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    if (!featureFlags().enrichment) throw new HttpError(404, "enrichment_disabled", "Enrichment is disabled.");
    const id = requireId((await context.params).id);
    const repo = repository();
    const candidate = await repo.getCandidate(id);
    if (!candidate) throw new HttpError(404, "not_found", "Candidate not found.");
    const username = githubUsername(candidate.github_url);
    if (!username) throw new HttpError(422, "github_profile_required", "Add an applicant GitHub profile URL first.");

    const { key, cap } = monidConfig();
    const reservation = await repo.reserveEnrichment(id, cap);
    if (reservation.status === "cached") return json(reservation.enrichment);
    if (reservation.status === "cap_reached") throw new HttpError(429, "enrichment_cap_reached", "Today's enrichment cap has been reached.");
    if (reservation.status === "in_progress") throw new HttpError(409, "enrichment_in_progress", "Enrichment is already running.");
    try {
      const enrichment = await fetchEnrichment(key, username, candidate);
      await repo.finishEnrichment(id, reservation.leaseId, enrichment);
      return json(enrichment);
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
