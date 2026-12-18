import type { Candidate } from "@/lib/contract";

export type Filter = "all" | "to_call" | "interviewed" | "review" | "test";
type LatestCall = NonNullable<Candidate["latestCall"]>;
export type Sort = "priority" | "score" | "recent";

/** latestCall can fall back to a test call, so live and test are always derived explicitly. */
export function liveCall(c: Candidate): LatestCall | null {
  if (c.latestLiveCall !== undefined) return c.latestLiveCall;
  return c.latestCall && (c.latestCall.mode === undefined || c.latestCall.mode === "live") ? c.latestCall : null;
}
export function testCall(c: Candidate): LatestCall | null {
  if (c.latestTestCall !== undefined) return c.latestTestCall;
  return c.latestCall?.mode === "test" ? c.latestCall : null;
}
export const hasTest = (c: Candidate) => testCall(c) !== null;

const REDIAL = new Set(["callback_requested", "no_response", "dropped", "partial"]);

export const isInterviewed = (c: Candidate) => liveCall(c)?.outcome === "completed";
export const needsReview = (c: Candidate) => liveCall(c)?.needs_review === true;
export const isToCall = (c: Candidate) => {
  const lc = liveCall(c);
  return !lc || (lc.outcome != null && REDIAL.has(lc.outcome)) || lc.status === "failed";
};

export type RowAction = "call" | "report" | "review" | "edit";
export function rowAction(c: Candidate): RowAction {
  const lc = liveCall(c);
  if (!lc) return "call";
  if (needsReview(c)) return "review";
  if (lc.outcome === "wrong_number") return "edit";
  if (isToCall(c)) return "call";
  return "report";
}

export function applyFilters(list: Candidate[], filter: Filter, query: string, sort: Sort) {
  const q = query.trim().toLowerCase();
  const shown = (c: Candidate) => (filter === "test" ? testCall(c) : liveCall(c));
  const score = (c: Candidate) => shown(c)?.judge_score ?? shown(c)?.technical_score ?? -1;
  const recent = (c: Candidate) => Date.parse(shown(c)?.created_at ?? c.created_at);
  return list
    .filter((c) => filter === "all" || (filter === "to_call" ? isToCall(c) : filter === "interviewed" ? isInterviewed(c) : filter === "test" ? hasTest(c) : needsReview(c)))
    .filter((c) => !q || `${c.name ?? ""} ${c.college ?? ""} ${c.city ?? ""}`.toLowerCase().includes(q))
    .sort((a, b) => {
      const key = sort === "priority" ? (c: Candidate) => c.priority?.score ?? -1 : sort === "score" ? score : recent;
      return key(b) - key(a) || recent(b) - recent(a) || a.id.localeCompare(b.id);
    });
}

type Summary = Pick<LatestCall, "status" | "outcome">;
/** Only queued or pending calls are in flight. An ended call with no outcome is finished with nothing extracted. */
export const isInFlight = (c: { status: LatestCall["status"] } | null | undefined) => c?.status === "pending" || c?.status === "queued";
/** Label for a call that has no classified outcome. */
export function noOutcomeLabel(c: Summary): string {
  return c.status === "failed" ? "Failed" : c.status === "ended" ? "Ended - no result" : "Calling";
}

export const POLL_MAX_MS = 10 * 60_000;
/** Poll only for calls that can still finish by webhook: not demo (simulated), and not stale. */
export function shouldPoll(calls: ({ status: LatestCall["status"]; created_at: string } | null | undefined)[], demo: boolean, now = Date.now()) {
  if (demo) return false;
  return calls.some((c) => c && isInFlight(c) && now - Date.parse(c.created_at) < POLL_MAX_MS);
}

/** Stable signature of the applicants a confirmation covers. */
export const batchSignature = (list: readonly Pick<Candidate, "id" | "phone">[]) => list.map((c) => `${c.id}:${c.phone}`).join("|");

/** A POST that returns an already finished call reused an earlier call. No new call was placed. */
export const reusedFinishedCall = (status: string) => status === "ended" || status === "failed";
export const REUSED_MESSAGE = "The last call for this applicant just ended, so no new call was placed. Try again in a minute.";
