import type { Call, CandidateRecord, Enrichment, PostCall, QuestionEvidence } from "./contract";
import { combinePriorities, computeLinkedInPriority, computePriority } from "./priority";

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

const demoLinkedInUrl = (index: number) => `https://example.invalid/in/fictional-demo-${index + 1}`;

export const demoCandidates: CandidateRecord[] = names.map((name, index) => ({
  id: id("8000", index),
  name,
  phone: `+120255501${String(index).padStart(2, "0")}`,
  college: index % 4 === 1 ? null : "Example Institute of Technology",
  city: index % 5 === 2 ? null : ["Pune", "Bengaluru", "Delhi"][index % 3],
  graduation_year: 2022 + index % 5,
  github_url: null,
  linkedin_url: demoLinkedInUrl(index),
  created_at: date(index + 1),
}));

const outcomes = [
  "completed", "partial", "completed", "wrong_number", "callback_requested",
  "not_interested", "no_response", "dropped", "completed", "completed", "completed",
] as const;
const scores = [5, 2, 4, null, null, null, null, null, 1, 3, 4] as const;
const languages = ["english", "hindi", "hinglish"] as const;

export const demoCalls: Call[] = outcomes.map((outcome, index) => {
  const score = scores[index];
  const needsReview = index === 2;
  const judgeScore = needsReview ? 2 : score;
  const answers = [
    { question: "How would you detect a cycle in a linked list?", quote: "I would move two pointers at different speeds." },
    { question: "What would you check before adding an index?", quote: "I would inspect the query plan and weigh the read speed against write cost." },
  ];
  const evidence: QuestionEvidence[] = score !== null && judgeScore !== null ? answers.map((answer) => ({
    ...answer, assessment: needsReview ? "The answer needs more detail to support the platform score." : "The answer supports the fictional assessment.",
    agent_score: score, judge_score: judgeScore,
  })) : [];
  const post_call: PostCall = {
    ...emptyPostCall,
    call_outcome: outcome,
    interview_completed: outcome === "completed",
    language_used: outcome === "no_response" ? null : languages[index % languages.length],
    technical_score: score,
    project_ownership: score === null ? null : score >= 4 ? "strong" : score >= 2 ? "some" : "weak",
    notice_period: score === null ? null : index % 2 ? "30 days" : "Available immediately",
    notice_period_days: score === null ? null : index % 2 ? 30 : 0,
    evidence: evidence.length ? evidence.map(({ quote }) => quote ?? "") : null,
    communication_score: score === null ? null : 3 + index % 3,
    recommendation: score === null ? "no_decision" : score >= 4 ? "shortlist" : score >= 2 ? "maybe" : "reject",
    callback_time: outcome === "callback_requested" ? "Tomorrow after 16:00 IST" : null,
    hr_summary: outcome === "callback_requested" ? "Applicant was busy and requested a callback." : "Fictional screening record.",
  };
  return {
    id: id("9000", index), candidate_id: demoCandidates[index].id,
    callkaro_call_sid: `demo-call-${index + 1}`, mode: index === 10 ? "test" : "live", status: "ended",
    created_at: date(index + 2), ended_at: date(index + 2),
    transcript: evidence.length ? evidence.map(({ question, quote }) => `Agent: ${question}\nApplicant: ${quote}`).join("\n") : null,
    recordingUrl: score === null ? null : "/demo/placeholder.wav", call_duration: score === null ? 15 : 300,
    hangup_reason: outcome === "callback_requested" ? "busy" : null,
    post_call, raw_post_call: post_call,
    judge: judgeScore === null ? null : {
      technical_score: judgeScore, communication_score: post_call.communication_score ?? 0,
      recommendation: needsReview ? "maybe" : post_call.recommendation ?? "no_decision",
      agreement: needsReview ? "needs_review" : "agrees",
      model: "fictional-demo", judged_at: date(index + 2), confidence: needsReview ? 0.7 : 0.86, evidence,
    },
    judge_error: null,
  };
});

export const demoEnrichments: Enrichment[] = demoCandidates.flatMap((candidate, index) => {
  if (!demoCalls.some((call) => call.candidate_id === candidate.id && call.judge)) return [];
  const github = {
    username: `fictional-demo-${index + 1}`, public_repos: 4 + index * 2,
    followers: 2 + index, has_bio: true, updated_at: date(index + 1),
  };
  const linkedin = {
    profile_url: demoLinkedInUrl(index),
    headline: "Software Developer", current_role: "Software Developer",
    years_experience: index + 1, education_present: true,
  };
  const priority = combinePriorities(computePriority(github, true), computeLinkedInPriority(linkedin));
  return [{
    candidate_id: candidate.id, enriched_at: date(index + 1), github, linkedin,
    suggested: {
      city: candidate.city ? null : { value: "Pune", source: "github", verified: false },
      college: candidate.college ? null : { value: "Example Technical College", source: "linkedin", verified: false },
    },
    priority_score: priority.score, priority_reasons: priority.reasons,
  }];
});
