import type { Call, CandidateRecord, PostCall } from "./contract";

export const emptyPostCall: PostCall = {
  call_outcome: null, interview_completed: null, language_used: null, callback_time: null,
  name_confirmed: null, college: null, graduation_year: null, city: null, notice_period: null,
  notice_period_days: null, details_corrected: null, technical_score: null, communication_score: null,
  project_ownership: null, strengths: null, gaps: null, evidence: null, red_flags: null,
  recommendation: null, recommendation_reason: null, hr_summary: null,
};

const names = [
  "Aarav Sample", "Mira Sample", "Vihaan Sample", "Anika Sample",
  "Kabir Sample", "Tara Sample", "Dev Sample", "Isha Sample",
  "Neel Sample", "Zoya Sample", "Rohan Sample", "Diya Sample",
];

const date = (day: number) => new Date(Date.UTC(2026, 0, day)).toISOString();
const id = (group: string, index: number) => `00000000-0000-4000-${group}-${String(index + 1).padStart(12, "0")}`;

export const demoCandidates: CandidateRecord[] = names.map((name, index) => ({
  id: id("8000", index),
  name,
  phone: `+120255501${String(index).padStart(2, "0")}`,
  college: index % 4 === 1 ? null : "Example Institute of Technology",
  city: index % 5 === 2 ? null : ["Pune", "Bengaluru", "Delhi"][index % 3],
  graduation_year: 2022 + index % 5,
  github_url: null,
  linkedin_url: null,
  created_at: date(index + 1),
}));

const outcomes = [
  "completed", "partial", "completed", "wrong_number", "callback_requested",
  "not_interested", "no_response", "dropped", "completed", "completed",
] as const;
const scores = [5, 2, 4, null, null, null, null, null, 1, 3] as const;
const languages = ["english", "hindi", "hinglish"] as const;

export const demoCalls: Call[] = outcomes.map((outcome, index) => {
  const score = scores[index];
  const post_call: PostCall = {
    ...emptyPostCall,
    call_outcome: outcome,
    interview_completed: outcome === "completed",
    language_used: outcome === "no_response" ? null : languages[index % languages.length],
    technical_score: score,
    communication_score: score === null ? null : 3 + index % 3,
    recommendation: score === null ? "no_decision" : score >= 4 ? "shortlist" : score >= 2 ? "maybe" : "reject",
    callback_time: outcome === "callback_requested" ? "Tomorrow after 16:00 IST" : null,
    hr_summary: outcome === "callback_requested" ? "Applicant was busy and requested a callback." : "Fictional screening record.",
  };
  return {
    id: id("9000", index), candidate_id: demoCandidates[index].id,
    callkaro_call_sid: `demo-call-${index + 1}`, mode: "live", status: "ended",
    created_at: date(index + 2), ended_at: date(index + 2), transcript: null,
    recordingUrl: null, call_duration: score === null ? 15 : 300,
    hangup_reason: outcome === "callback_requested" ? "busy" : null,
    post_call, raw_post_call: post_call, judge: null, judge_error: null,
  };
});
