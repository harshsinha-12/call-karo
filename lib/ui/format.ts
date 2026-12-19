import type { Candidate } from "@/lib/contract";

/** "1 applicant", "2 applicants". */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function duration(seconds: number | null | undefined) {
  if (seconds == null) return "-";
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return m ? `${m}m ${String(s).padStart(2, "0")}s` : `${s}s`;
}

export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function when(iso: string) {
  return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Calcutta" });
}

export function maskPhone(phone: string) {
  return phone.length > 6 ? `${phone.slice(0, 3)}${"•".repeat(3)} ${"•".repeat(2)}${phone.slice(-3)}` : "•••";
}

export function sub(c: Pick<Candidate, "college" | "graduation_year" | "city">) {
  return [c.college, c.graduation_year, c.city].filter((v) => v != null && v !== "").join(" · ");
}

export const OUTCOME: Record<string, { label: string; tone: "good" | "warn" | "bad" | "neutral" }> = {
  completed: { label: "Interviewed", tone: "good" },
  partial: { label: "Partial", tone: "warn" },
  callback_requested: { label: "Callback", tone: "warn" },
  wrong_number: { label: "Wrong number", tone: "bad" },
  not_interested: { label: "Not interested", tone: "neutral" },
  no_response: { label: "No answer", tone: "neutral" },
  dropped: { label: "Dropped", tone: "bad" },
};

export const VERDICT: Record<string, { label: string; tone: "good" | "warn" | "bad" | "neutral" }> = {
  shortlist: { label: "Shortlist", tone: "good" },
  maybe: { label: "Maybe", tone: "warn" },
  reject: { label: "Reject", tone: "bad" },
  no_decision: { label: "No decision", tone: "neutral" },
};

export const LANGUAGE: Record<string, string> = { english: "English", hindi: "Hindi", hinglish: "Hinglish" };
export const OWNERSHIP: Record<string, string> = { strong: "Strong", some: "Some", weak: "Weak", not_asked: "Not asked" };
