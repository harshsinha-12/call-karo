import type { Candidate } from "@/lib/contract";

export type Filter = "all" | "to_call" | "interviewed" | "review";
export type Sort = "priority" | "score" | "recent";

const REDIAL = new Set(["callback_requested", "no_response", "dropped", "partial"]);

export const isInterviewed = (c: Candidate) => c.latestCall?.outcome === "completed";
export const needsReview = (c: Candidate) => c.latestCall?.needs_review === true;
export const isToCall = (c: Candidate) =>
  !c.latestCall || (c.latestCall.outcome != null && REDIAL.has(c.latestCall.outcome)) || c.latestCall.status === "failed";

export type RowAction = "call" | "report" | "review" | "edit";
export function rowAction(c: Candidate): RowAction {
  if (!c.latestCall) return "call";
  if (needsReview(c)) return "review";
  if (c.latestCall.outcome === "wrong_number") return "edit";
  if (isToCall(c)) return "call";
  return "report";
}

export function applyFilters(list: Candidate[], filter: Filter, query: string, sort: Sort) {
  const q = query.trim().toLowerCase();
  const score = (c: Candidate) => c.latestCall?.judge_score ?? c.latestCall?.technical_score ?? -1;
  const recent = (c: Candidate) => Date.parse(c.latestCall?.created_at ?? c.created_at);
  return list
    .filter((c) => filter === "all" || (filter === "to_call" ? isToCall(c) : filter === "interviewed" ? isInterviewed(c) : needsReview(c)))
    .filter((c) => !q || `${c.name ?? ""} ${c.college ?? ""} ${c.city ?? ""}`.toLowerCase().includes(q))
    .sort((a, b) => {
      const key = sort === "priority" ? (c: Candidate) => c.priority?.score ?? -1 : sort === "score" ? score : recent;
      return key(b) - key(a) || recent(b) - recent(a) || a.id.localeCompare(b.id);
    });
}
