import { candidateInputSchema, candidateQuerySchema, type Candidate, type CandidateQuery } from "@/lib/contract";
import { featureFlags } from "@/lib/env";
import { handle, json, readJson } from "@/lib/http";
import { repository } from "@/lib/repository";

function rank(candidate: Candidate, sort: CandidateQuery["sort"]) {
  if (sort === "priority") return candidate.priority?.score ?? -1;
  if (sort === "score") return candidate.latestCall?.judge_score ?? candidate.latestCall?.technical_score ?? -1;
  return 0;
}

export function GET(request: Request) {
  return handle(async () => {
    const { sort, status } = candidateQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    const candidates = await repository().listCandidates();
    const enrichment = featureFlags().enrichment;
    return json(candidates
      .map((candidate) => enrichment ? candidate : { ...candidate, priority: null })
      .filter(({ latestCall }) => !status || latestCall?.outcome === status || latestCall?.status === status
        || (!latestCall && status === "uncalled"))
      .sort((a, b) => rank(b, sort) - rank(a, sort)
        || Date.parse(b.latestCall?.created_at ?? b.created_at) - Date.parse(a.latestCall?.created_at ?? a.created_at)
        || a.id.localeCompare(b.id)));
  });
}

export function POST(request: Request) {
  return handle(async () => json(await repository().createCandidate(candidateInputSchema.parse(await readJson(request))), 201));
}
