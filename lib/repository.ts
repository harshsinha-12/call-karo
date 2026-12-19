import "server-only";
import type { OutboundDialTarget, OutboundReservation } from "./callkaro";
import type { EnrichmentReservation, EnrichmentSources } from "./monid";
import type { StoredResume } from "./resume";
import type { JudgeUpdate } from "./judge";
import type { EndedCall, WebhookMatch } from "./call-ended";
import { randomUUID } from "node:crypto";
import type { Call, CallListItem, Candidate, CandidateRecord, CallRequest, CreateCandidateRequest, Enrichment, Resume, UpdateCandidateRequest } from "./contract";
import { demoCalls, demoCandidates, demoEnrichments } from "./seed";
import { featureFlags } from "./env";
import { SupabaseRepository } from "./supabase-repository";

export interface Repository {
  getEnrichmentSetting(): Promise<boolean | null>;
  setEnrichmentSetting(value: boolean): Promise<void>;
  getResume(id: string): Promise<Resume | null>;
  saveResume(id: string, resume: StoredResume): Promise<void>;
  deleteResume(id: string): Promise<void>;
  listCandidates(): Promise<Candidate[]>;
  getCandidate(id: string): Promise<Candidate | null>;
  createCandidate(input: CreateCandidateRequest, selfTest?: boolean): Promise<Candidate>;
  updateCandidate(id: string, patch: UpdateCandidateRequest): Promise<boolean>;
  listCalls(mode?: CallRequest["mode"]): Promise<CallListItem[]>;
  candidateCalls(id: string): Promise<Call[]>;
  getCall(id: string): Promise<Call | null>;
  getCallBySid(sid: string): Promise<Call | null>;
  saveJudge(call: Pick<Call, "id" | "callkaro_call_sid">, update: JudgeUpdate): Promise<void>;
  beginOutboundCall(candidateId: string, mode: CallRequest["mode"], key: string | null, target: OutboundDialTarget): Promise<OutboundReservation>;
  settleOutboundCall(id: string, sid: string | null, status: "queued" | "failed"): Promise<Call["status"]>;
  getEnrichment(id: string): Promise<Enrichment | null>;
  reserveEnrichment(id: string, cap: number, sources: EnrichmentSources): Promise<EnrichmentReservation>;
  finishEnrichment(id: string, leaseId: string, result: Enrichment | null): Promise<boolean>;
  ingestEndedCall(input: EndedCall, match: WebhookMatch): Promise<{ id: string; firstDelivery: boolean }>;
}

function summarizeCall(call: Call) {
  return {
    id: call.id,
    status: call.status,
    created_at: call.created_at,
    outcome: call.post_call?.call_outcome ?? null,
    technical_score: call.post_call?.technical_score ?? null,
    judge_score: call.judge?.technical_score ?? null,
    recommendation: call.post_call?.recommendation ?? null,
    needs_review: call.judge?.agreement === "needs_review",
  };
}

// Repository summaries keep latestCall live. Only the response projection may fall back to a test call.
export function showCandidateCalls(candidate: Candidate, includeTest: boolean): Candidate {
  const latestLiveCall = candidate.latestCall;
  const latestTestCall = includeTest ? candidate.latestTestCall ?? null : null;
  return { ...candidate, latestCall: latestLiveCall ?? latestTestCall, latestLiveCall, latestTestCall };
}

export class MemoryRepository implements Repository {
  private enrichmentSetting: boolean | null = null;
  private resumes = new Map<string, StoredResume>();
  protected candidates: CandidateRecord[];
  protected calls: Call[];
  private testDestinations = new Map<string, string | null>();
  private outboundKeys = new Map<string, string>();
  private callRate = { minute: -1, total: 0, byCandidate: new Map<string, number>() };
  private judgeAttempts = new Map<string, string>();
  private enrichmentLeases = new Map<string, { leaseId: string; expiresAt: number }>();
  private enrichmentBudget = { day: "", count: 0 };
  private rawWebhooks = new Map<string, EndedCall["raw_webhook"]>();
  protected enrichments = new Map<string, Enrichment>();

  constructor(candidates = demoCandidates, calls = demoCalls) {
    this.candidates = structuredClone(candidates);
    this.calls = structuredClone(calls);
    if (candidates === demoCandidates) {
      for (const enrichment of structuredClone(demoEnrichments)) this.enrichments.set(enrichment.candidate_id, enrichment);
    }
  }

  async getEnrichmentSetting() {
    return this.enrichmentSetting;
  }

  async setEnrichmentSetting(value: boolean) {
    this.enrichmentSetting = value;
  }

  async getResume(id: string) {
    const resume = this.resumes.get(id);
    if (!resume) return null;
    const { filename, summary, updatedAt } = resume;
    return { filename, summary, updatedAt };
  }

  async saveResume(id: string, resume: StoredResume) {
    this.resumes.set(id, resume);
  }

  async deleteResume(id: string) {
    this.resumes.delete(id);
  }

  async listCandidates() {
    return Promise.all(this.candidates.filter((candidate) => !candidate.self_test).map((candidate) => this.view(candidate)));
  }

  async getCandidate(id: string) {
    const candidate = this.candidates.find((item) => item.id === id);
    return candidate ? this.view(candidate) : null;
  }

  async createCandidate(input: CreateCandidateRequest, selfTest = false) {
    const candidate = {
      ...(selfTest ? { self_test: true } : {}),
      id: randomUUID(), created_at: new Date().toISOString(), phone: input.phone,
      name: input.name ?? null, college: input.college ?? null, city: input.city ?? null,
      graduation_year: input.graduation_year ?? null, github_url: input.github_url ?? null,
      linkedin_url: input.linkedin_url ?? null,
    };
    this.candidates.push(candidate);
    return { ...candidate, latestCall: null, latestTestCall: null, priority: null };
  }

  async updateCandidate(id: string, patch: UpdateCandidateRequest) {
    const candidate = this.candidates.find((item) => item.id === id);
    if (!candidate) return false;
    const oldGithub = candidate.github_url;
    const oldLinkedIn = candidate.linkedin_url;
    Object.assign(candidate, patch);
    if (candidate.github_url !== oldGithub || candidate.linkedin_url !== oldLinkedIn) {
      this.enrichments.delete(id);
      this.enrichmentLeases.delete(id);
    }
    return true;
  }

  async listCalls(mode?: CallRequest["mode"]): Promise<CallListItem[]> {
    const names = new Map(this.candidates.map((candidate) => [candidate.id, candidate.name]));
    return this.calls.filter((call) => !mode || call.mode === mode).map((call) => {
      const { created_at, ...summary } = summarizeCall(call);
      return {
        ...summary, mode: call.mode, createdAt: created_at, candidateId: call.candidate_id,
        candidateName: call.candidate_id ? names.get(call.candidate_id) ?? null : null,
        communication_score: call.post_call?.communication_score ?? null,
        judge_communication_score: call.judge?.communication_score ?? null,
      };
    });
  }

  async candidateCalls(id: string) {
    return this.calls.filter((call) => call.candidate_id === id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
  }

  async getCall(id: string) {
    return this.calls.find((call) => call.id === id) ?? null;
  }

  async getCallBySid(sid: string) {
    return this.calls.find((call) => call.callkaro_call_sid === sid) ?? null;
  }

  async saveJudge(reference: Pick<Call, "id" | "callkaro_call_sid">, update: JudgeUpdate) {
    const key = reference.callkaro_call_sid ?? reference.id;
    const call = this.calls.find((item) => reference.callkaro_call_sid
      ? item.callkaro_call_sid === reference.callkaro_call_sid : item.id === reference.id);
    if (!call) throw new Error("Call for judgment not found");
    if (update.attemptedAt < (this.judgeAttempts.get(key) ?? "")) return;
    this.judgeAttempts.set(key, update.attemptedAt);
    call.judge = update.judge ?? call.judge;
    call.judge_error = update.error;
  }

  async beginOutboundCall(candidateId: string, mode: CallRequest["mode"], key: string | null, target: OutboundDialTarget): Promise<OutboundReservation> {
    const recentCutoff = Date.now() - 60000;
    const existing = this.calls.findLast((call) => {
      if (call.candidate_id !== candidateId || call.mode !== mode) return false;
      const previousKey = this.outboundKeys.get(call.id) ?? null;
      if (previousKey !== key) return false;
      if (key !== null) return true;
      if (mode === "test" && this.testDestinations.has(call.id)
        && this.testDestinations.get(call.id) !== target.testNumber) return false;
      return call.status === "pending" || call.status === "queued"
        || (call.status === "ended" && Date.parse(call.ended_at ?? call.created_at) >= recentCutoff);
    });
    if (existing) return { kind: "reused", callId: existing.id, status: existing.status };
    const candidate = this.candidates.find((item) => item.id === candidateId);
    if (candidate?.phone !== target.expectedPhone) return { kind: "candidate_phone_changed" };
    if (mode === "test") {
      if (target.consent !== true) throw new Error("Test consent is required");
      if (candidate.self_test && target.testNumber && candidate.phone !== target.testNumber) {
        return { kind: "test_destination_changed" };
      }
      if (this.candidates.some((item) => !item.self_test && item.phone === target.testNumber)) {
        return { kind: "test_destination_conflict" };
      }
      const now = Date.now();
      const today = new Date(now).toISOString().slice(0, 10);
      const testCalls = this.calls.filter((call) => call.mode === "test");
      const recentForDestination = testCalls.filter((call) => this.testDestinations.get(call.id) === target.testNumber
        && Date.parse(call.created_at) > now - 86400000);
      if (recentForDestination.length >= 3) return { kind: "test_destination_limit" };
      const todayCount = testCalls.filter((call) => call.created_at.startsWith(today)).length;
      if (todayCount >= (target.testDailyCap ?? 30)) return { kind: "test_daily_limit" };
    }
    if (!this.takeCallRateSlot(candidateId)) return { kind: "rate_limited" };

    const call = this.createOutboundCall(candidateId, mode);
    if (mode === "test") {
      this.testDestinations.set(call.id, target.testNumber);
      call.test_consent = true;
      call.test_consent_at = call.created_at;
    }
    if (key !== null) this.outboundKeys.set(call.id, key);
    return { kind: "created", callId: call.id, status: call.status };
  }

  private takeCallRateSlot(candidateId: string) {
    const minute = Math.floor(Date.now() / 60000);
    if (this.callRate.minute !== minute) this.callRate = { minute, total: 0, byCandidate: new Map() };
    const attempts = this.callRate.byCandidate.get(candidateId) ?? 0;
    if (attempts >= 2 || this.callRate.total >= 12) return false;
    this.callRate.byCandidate.set(candidateId, attempts + 1);
    this.callRate.total += 1;
    return true;
  }

  createOutboundCall(candidateId: string, mode: CallRequest["mode"]) {
    const call: Call = {
      id: randomUUID(), candidate_id: candidateId, mode, status: "pending", callkaro_call_sid: null,
      created_at: new Date().toISOString(), ended_at: null, transcript: null, recordingUrl: null,
      call_duration: null, hangup_reason: null, post_call: null, raw_post_call: null, judge: null, judge_error: null,
    };
    this.calls.push(call);
    return call;
  }

  async settleOutboundCall(id: string, sid: string | null, status: "queued" | "failed") {
    const call = this.calls.find((item) => item.id === id);
    if (!call) throw new Error("Outbound call row is missing");
    if (call.status === "pending" && sid) {
      const orphan = this.calls.find((item) => item.callkaro_call_sid === sid && item.id !== id);
      if (orphan) {
        if (orphan.mode !== null) throw new Error("Call SID belongs to another outbound call");
        const { candidate_id, mode, created_at } = call;
        Object.assign(call, orphan, { id, candidate_id, mode, created_at });
        this.calls = this.calls.filter((item) => item !== orphan);
      }
    }
    if (call.status === "pending") {
      call.callkaro_call_sid = sid;
      call.status = status;
    }
    return call.status;
  }

  async ingestEndedCall(input: EndedCall, match: WebhookMatch) {
    const existing = this.calls.find((call) => call.callkaro_call_sid === input.callkaro_call_sid)
      ?? this.calls.find((call) => call.id === match.callId && call.mode !== null && !call.callkaro_call_sid
        && (!match.candidateId || call.candidate_id === match.candidateId));
    if (existing?.status === "ended") return { id: existing.id, firstDelivery: false };

    const { raw_webhook, ...fields } = input;
    const id = existing?.id ?? randomUUID();
    const now = new Date().toISOString();
    const candidate = this.candidates.find((item) => item.id === match.candidateId);
    const snapshot: Call = {
      id, ...fields, status: "ended", candidate_id: existing?.candidate_id ?? candidate?.id ?? null,
      mode: existing?.mode ?? null, created_at: existing?.created_at ?? now, ended_at: now,
      judge: null, judge_error: null,
    };
    this.rawWebhooks.set(input.callkaro_call_sid, raw_webhook);
    if (existing) Object.assign(existing, snapshot);
    else this.calls.push(snapshot);
    return { id, firstDelivery: true };
  }

  async getEnrichment(id: string): Promise<Enrichment | null> {
    return this.enrichments.get(id) ?? null;
  }

  async reserveEnrichment(id: string, cap: number, sources: EnrichmentSources): Promise<EnrichmentReservation> {
    const now = Date.now();
    const candidate = this.candidates.find((item) => item.id === id);
    if (!candidate || candidate.github_url !== sources.github_url || candidate.linkedin_url !== sources.linkedin_url) {
      return { status: "profile_changed" };
    }
    const enrichment = this.enrichments.get(id);
    if (enrichment && Date.parse(enrichment.enriched_at) > now - 86400000
      && Boolean(enrichment.github) === Boolean(sources.github) && Boolean(enrichment.linkedin) === Boolean(sources.linkedin)) {
      return { status: "cached", enrichment };
    }
    if ((this.enrichmentLeases.get(id)?.expiresAt ?? 0) > now) return { status: "in_progress" };
    const day = new Date(now).toISOString().slice(0, 10);
    if (this.enrichmentBudget.day !== day) this.enrichmentBudget = { day, count: 0 };
    const count = Number(Boolean(sources.github)) + Number(Boolean(sources.linkedin));
    if (count < 1 || this.enrichmentBudget.count + count > cap) return { status: "cap_reached" };
    this.enrichmentBudget.count += count;
    const leaseId = randomUUID();
    this.enrichmentLeases.set(id, { leaseId, expiresAt: now + 60000 });
    return { status: "reserved", leaseId };
  }

  async finishEnrichment(id: string, leaseId: string, result: Enrichment | null) {
    if (this.enrichmentLeases.get(id)?.leaseId !== leaseId) return false;
    if (result) this.enrichments.set(id, result);
    this.enrichmentLeases.delete(id);
    return true;
  }

  private async view(candidate: CandidateRecord) {
    const [calls, enrichment] = await Promise.all([this.candidateCalls(candidate.id), this.getEnrichment(candidate.id)]);
    const live = calls.find((call) => call.mode === "live");
    const test = calls.find((call) => call.mode === "test");
    return {
      ...candidate,
      latestCall: live ? { ...summarizeCall(live), mode: "live" as const } : null,
      latestTestCall: test ? { ...summarizeCall(test), mode: "test" as const } : null,
      priority: enrichment ? { score: enrichment.priority_score, reasons: enrichment.priority_reasons } : null,
    };
  }
}

const state = globalThis as typeof globalThis & { callKaroDemo?: MemoryRepository };
export function repository(): Repository {
  if (featureFlags().demo) return state.callKaroDemo ??= new MemoryRepository();
  return new SupabaseRepository(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
}
