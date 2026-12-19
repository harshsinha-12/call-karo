import { z } from "zod";

export const e164Schema = z.string().trim().regex(/^\+[1-9]\d{1,14}$/, "Use an E.164 phone number");
const maskedTestPhoneSchema = z.string().regex(/^•••• \d{4}$/);
export const outcomeSchema = z.enum([
  "completed", "partial", "callback_requested", "wrong_number",
  "not_interested", "no_response", "dropped",
]);
export const recommendationSchema = z.enum(["shortlist", "maybe", "reject", "no_decision"]);
export const scoreSchema = z.number().int().min(0).max(5);
const text = z.string().trim().min(1).max(300);
const profileUrl = z.url({ protocol: /^https?$/ }).max(500);
const graduationYear = z.number().int().min(1900).max(2200);

export const candidateInputSchema = z.object({
  name: text.nullish(),
  college: text.nullish(),
  graduation_year: graduationYear.nullish(),
  city: text.nullish(),
  phone: e164Schema,
  github_url: profileUrl.nullish(),
  linkedin_url: profileUrl.nullish(),
});
export type CreateCandidateRequest = z.infer<typeof candidateInputSchema>;

export const postCallSchema = z.object({
  call_outcome: outcomeSchema.nullable(),
  interview_completed: z.boolean().nullable(),
  language_used: z.enum(["english", "hindi", "hinglish"]).nullable(),
  callback_time: z.string().nullable(),
  name_confirmed: z.boolean().nullable(),
  college: z.string().nullable(),
  graduation_year: graduationYear.nullable(),
  city: z.string().nullable(),
  notice_period: z.string().nullable(),
  notice_period_days: z.number().int().nonnegative().nullable(),
  details_corrected: z.string().nullable(),
  technical_score: scoreSchema.nullable(),
  communication_score: scoreSchema.nullable(),
  project_ownership: z.enum(["strong", "some", "weak", "not_asked"]).nullable(),
  strengths: z.array(z.string()).nullable(),
  gaps: z.array(z.string()).nullable(),
  evidence: z.array(z.string()).nullable(),
  red_flags: z.array(z.string()).nullable(),
  recommendation: recommendationSchema.nullable(),
  recommendation_reason: z.string().nullable(),
  hr_summary: z.string().nullable(),
});
export type PostCall = z.infer<typeof postCallSchema>;

export const questionEvidenceSchema = z.object({
  question: z.string(),
  quote: z.string().max(240).nullable(),
  assessment: z.string(),
  agent_score: scoreSchema.nullable().optional(),
  judge_score: scoreSchema.nullable().optional(),
});
export type QuestionEvidence = z.infer<typeof questionEvidenceSchema>;

export const judgeOutputSchema = z.object({
  technical_score: scoreSchema,
  communication_score: scoreSchema,
  recommendation: recommendationSchema,
  evidence: z.array(questionEvidenceSchema).max(10),
  confidence: z.number().min(0).max(1),
});
export const judgeSchema = judgeOutputSchema.extend({
  agreement: z.enum(["agrees", "needs_review", "no_comparison"]),
  model: z.string(),
  judged_at: z.iso.datetime({ offset: true }),
});
export type Judge = z.infer<typeof judgeSchema>;

export const prioritySchema = z.object({
  score: z.number().int().min(0).max(100),
  reasons: z.array(z.string()),
});
const suggestionSchema = z.object({
  value: z.string(),
  source: z.enum(["github", "linkedin"]),
  verified: z.literal(false),
});
export const enrichmentSchema = z.object({
  candidate_id: z.uuid(),
  enriched_at: z.iso.datetime({ offset: true }),
  github: z.object({
    username: z.string(),
    public_repos: z.number().int().nonnegative().nullable(),
    followers: z.number().int().nonnegative().nullable(),
    updated_at: z.string().nullable(),
    has_bio: z.boolean(),
  }).nullable(),
  linkedin: z.object({
    profile_url: z.string(),
    headline: z.string().nullable().optional(),
    current_role: z.string().nullable().optional(),
    years_experience: z.number().nonnegative().optional(),
    education_present: z.boolean().optional(),
  }).nullable(),
  suggested: z.object({ college: suggestionSchema.nullable(), city: suggestionSchema.nullable() }),
  priority_score: prioritySchema.shape.score,
  priority_reasons: prioritySchema.shape.reasons,
});
export type Enrichment = z.infer<typeof enrichmentSchema>;

export const callStatusSchema = z.enum(["pending", "queued", "ended", "failed"]);
export const testProfileRequestSchema = z.object({
  phone: e164Schema.optional(),
  name: text.optional(),
}).strict();
export type TestProfileRequest = z.infer<typeof testProfileRequestSchema>;
export const testProfileResponseSchema = z.object({ candidateId: z.uuid() });
export type TestProfileResponse = z.infer<typeof testProfileResponseSchema>;
export const callRequestSchema = testProfileRequestSchema.extend({
  mode: z.enum(["test", "live"]),
  confirm: z.boolean().optional(),
  consent: z.boolean().optional(),
}).strip();
export type CallRequest = z.infer<typeof callRequestSchema>;
export const outboundIdempotencyKeySchema = z.string().regex(/^[A-Za-z0-9._:-]{1,128}$/, "Invalid Idempotency-Key");
export const callResponseSchema = z.object({ callId: z.uuid(), status: callStatusSchema });
export type CallResponse = z.infer<typeof callResponseSchema>;
export const callSchema = z.object({
  id: z.uuid(),
  candidate_id: z.uuid().nullable(),
  callkaro_call_sid: z.string().nullable(),
  mode: callRequestSchema.shape.mode.nullable(),
  status: callStatusSchema,
  created_at: z.iso.datetime({ offset: true }),
  ended_at: z.iso.datetime({ offset: true }).nullable(),
  transcript: z.string().nullable(),
  recordingUrl: z.string().nullable(),
  call_duration: z.number().nonnegative().nullable(),
  hangup_reason: z.string().nullable(),
  post_call: postCallSchema.nullable(),
  raw_post_call: z.json(),
  judge: judgeSchema.nullable(),
  judge_error: z.string().nullable(),
  test_consent: z.boolean().nullable().optional(),
  test_consent_at: z.iso.datetime({ offset: true }).nullable().optional(),
});
export type Call = z.infer<typeof callSchema>;

export const latestCallSchema = z.object({
  id: z.uuid(),
  // Optional in the parser for clients consuming responses from an older deployment.
  mode: callRequestSchema.shape.mode.optional(),
  status: callStatusSchema,
  created_at: z.iso.datetime({ offset: true }),
  outcome: outcomeSchema.nullable(),
  technical_score: scoreSchema.nullable(),
  judge_score: scoreSchema.nullable(),
  recommendation: recommendationSchema.nullable(),
  needs_review: z.boolean(),
});
export const callListItemSchema = latestCallSchema.omit({ created_at: true }).extend({
  candidateId: z.uuid().nullable(),
  candidateName: z.string().nullable(),
  mode: callRequestSchema.shape.mode.nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  communication_score: scoreSchema.nullable(),
  judge_communication_score: scoreSchema.nullable(),
});
export type CallListItem = z.infer<typeof callListItemSchema>;
export type CallsResponse = CallListItem[];
export const callListQuerySchema = z.object({ mode: callRequestSchema.shape.mode.optional() });
export type CallListQuery = z.infer<typeof callListQuerySchema>;

export const candidatePatchSchema = candidateInputSchema.partial().strict().refine(
  (input) => Object.keys(input).length > 0, "Provide at least one candidate field",
);
export type UpdateCandidateRequest = z.infer<typeof candidatePatchSchema>;

export const candidateRecordSchema = candidateInputSchema.extend({
  id: z.uuid(),
  name: text.nullable(),
  college: text.nullable(),
  graduation_year: graduationYear.nullable(),
  city: text.nullable(),
  github_url: profileUrl.nullable(),
  linkedin_url: profileUrl.nullable(),
  created_at: z.iso.datetime({ offset: true }),
  self_test: z.boolean().optional(),
});
export type CandidateRecord = z.infer<typeof candidateRecordSchema>;
export const candidateSchema = candidateRecordSchema.extend({
  latestCall: latestCallSchema.nullable(),
  latestLiveCall: latestCallSchema.nullable().optional(),
  latestTestCall: latestCallSchema.nullable().optional(),
  priority: prioritySchema.nullable(),
});
export type Candidate = z.infer<typeof candidateSchema>;
const resumeLine = (limit: number) => z.string().trim().min(1).max(limit);
const experienceEntry = z.object({
  company: resumeLine(100), role: resumeLine(100), one_line: resumeLine(160),
});
const projectEntry = z.object({
  name: resumeLine(100), one_line: resumeLine(160), tech: z.array(resumeLine(40)).max(6),
});
const experienceDetail = {
  end: resumeLine(30).nullable(), tech: z.array(resumeLine(40)).max(6), highlights: z.array(resumeLine(200)).max(3),
};
const projectDetail = { highlights: z.array(resumeLine(200)).max(3) };
// Stored summaries. The detail fields are optional because older uploads do not have them.
export const resumeSummarySchema = z.object({
  headline: resumeLine(160).nullable(),
  education: z.object({ college: resumeLine(120).nullable(), year: graduationYear.nullable() }),
  experience: z.array(experienceEntry.extend(z.object(experienceDetail).partial().shape)).max(4),
  projects: z.array(projectEntry.extend(z.object(projectDetail).partial().shape)).max(3),
  skills: z.array(resumeLine(40)).max(10),
  probe_topics: z.array(resumeLine(100)).max(5),
});
// New extractions. Strict structured output requires every field.
export const resumeExtractionSchema = resumeSummarySchema.extend({
  experience: z.array(experienceEntry.extend(experienceDetail)).max(4),
  projects: z.array(projectEntry.extend(projectDetail)).max(3),
});
export type ResumeSummary = z.infer<typeof resumeSummarySchema>;
export const resumeSchema = z.object({
  filename: resumeLine(255),
  summary: resumeSummarySchema,
  updatedAt: z.iso.datetime({ offset: true }),
});
export type Resume = z.infer<typeof resumeSchema>;
export const resumeUploadField = "file";
export const resumeMaxBytes = 4 * 1024 * 1024;
export type UploadResumeResponse = Resume;
export type DeleteResumeResponse = { resume: null };
export const candidateDetailSchema = candidateSchema.extend({
  phone: z.union([e164Schema, maskedTestPhoneSchema]),
  calls: z.array(callSchema),
  enrichment: enrichmentSchema.nullable(),
  // Older deployments omit this field.
  resume: resumeSchema.nullable().optional(),
}).refine(({ self_test, phone }) => self_test ? maskedTestPhoneSchema.safeParse(phone).success : e164Schema.safeParse(phone).success, {
  path: ["phone"], message: "Test profiles use a masked phone number.",
});
export type CandidateDetail = z.infer<typeof candidateDetailSchema>;
export const candidateQuerySchema = z.object({
  sort: z.enum(["priority", "score", "recent"]).default("recent"),
  status: z.union([outcomeSchema, callStatusSchema, z.literal("uncalled")]).optional(),
  includeTest: z.enum(["true", "false"]).transform((value) => value === "true").optional(),
});
export type CandidateQuery = z.infer<typeof candidateQuerySchema>;

export const dashboardLoginSchema = z.object({ passcode: z.string().min(1).max(1024) }).strict();
export type DashboardLoginRequest = z.infer<typeof dashboardLoginSchema>;
export const dashboardAuthResponseSchema = z.object({ authenticated: z.boolean() });
export type DashboardAuthResponse = z.infer<typeof dashboardAuthResponseSchema>;

export const featureFlagsSchema = z.object({
  judge: z.boolean(),
  enrichment: z.boolean(),
  liveCalls: z.boolean(),
  demo: z.boolean(),
});
export type FeatureFlags = z.infer<typeof featureFlagsSchema>;
export const settingsPatchSchema = z.object({ enrichment: z.boolean() }).strict();
export type SettingsPatchRequest = z.infer<typeof settingsPatchSchema>;
export const settingsSchema = z.object({
  flags: featureFlagsSchema,
  testPhoneMasked: z.string().nullable(),
  // Older deployments omit these fields.
  enrichmentAvailable: z.boolean().optional(),
  testCallCountryCodes: z.array(z.string()).optional(),
  resumeMaxBytes: z.number().int().positive().optional(),
});
export type SettingsResponse = z.infer<typeof settingsSchema>;
export type CandidatesResponse = Candidate[];
export type CreateCandidateResponse = Candidate;
export type CandidateDetailResponse = CandidateDetail;
export type UpdateCandidateResponse = CandidateDetail;
export type CallDetailResponse = Call;
export type JudgeResponse = Judge;
export type EnrichmentResponse = Enrichment;
export type WebhookResponse = { received: true };
export const errorSchema = z.object({ error: z.object({
  code: z.string(),
  message: z.string(),
  retry_after_seconds: z.number().int().positive().optional(),
}) });
export type ApiErrorResponse = z.infer<typeof errorSchema>;
export const extrasErrorStatus = {
  judge_cooldown: 429,
  enrichment_unavailable: 503,
  test_consent_required: 400,
  invalid_test_phone: 422,
  test_country_not_allowed: 422,
  test_destination_conflict: 403,
  test_destination_changed: 409,
  test_daily_limit: 429,
  test_call_unconfigured: 503,
  test_profile_only: 403,
  invalid_resume_upload: 400,
  resume_too_large: 413,
  invalid_pdf: 422,
  no_extractable_text: 422,
  resume_unconfigured: 503,
  resume_failed: 502,
} as const;
export type ExtrasErrorCode = keyof typeof extrasErrorStatus;
