import { candidateInputSchema, candidateQuerySchema, type Candidate, type CandidateQuery } from "@/lib/contract";
import { effectiveFlags } from "@/lib/settings";
import { handle, json, readJson } from "@/lib/http";
import { repository, showCandidateCalls } from "@/lib/repository";

function rank(candidate: Candidate, sort: CandidateQuery["sort"]) {
  if (sort === "priority") return candidate.priority?.score ?? -1;
  if (sort === "score") return candidate.latestCall?.judge_score ?? candidate.latestCall?.technical_score ?? -1;
  return 0;
}

export function GET(request: Request) {
  return handle(async () => {
    const { sort, status, includeTest } = candidateQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    const repo = repository();
    const [candidates, flags] = await Promise.all([repo.listCandidates(), effectiveFlags(repo)]);
    const showTests = includeTest ?? !flags.liveCalls;
    return json(candidates
      .map((candidate) => flags.enrichment || flags.demo ? candidate : { ...candidate, priority: null })
      .filter(({ latestCall }) => !status || latestCall?.outcome === status || latestCall?.status === status
        || (!latestCall && status === "uncalled"))
      .sort((a, b) => rank(b, sort) - rank(a, sort)
        || Date.parse(b.latestCall?.created_at ?? b.created_at) - Date.parse(a.latestCall?.created_at ?? a.created_at)
        || a.id.localeCompare(b.id))
      .map((candidate) => showCandidateCalls(candidate, showTests)));
  });
}

export function POST(request: Request) {
  return handle(async () => {
    const candidate = await repository().createCandidate(candidateInputSchema.parse(await readJson(request)));
    return json(showCandidateCalls(candidate, false), 201);
  });
}
