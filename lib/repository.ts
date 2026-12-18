import "server-only";
import { randomUUID } from "node:crypto";
import type { Call, Candidate, CandidateRecord, CallRequest, CreateCandidateRequest, Enrichment } from "./contract";
import { demoCalls, demoCandidates } from "./seed";
import { featureFlags } from "./env";
import { SupabaseRepository } from "./supabase-repository";

export interface Repository {
  listCandidates(): Promise<Candidate[]>;
  getCandidate(id: string): Promise<Candidate | null>;
  createCandidate(input: CreateCandidateRequest): Promise<Candidate>;
  candidateCalls(id: string): Promise<Call[]>;
  getCall(id: string): Promise<Call | null>;
  createOutboundCall(candidateId: string, mode: CallRequest["mode"]): Promise<Call>;
  settleOutboundCall(id: string, sid: string | null, status: "queued" | "failed"): Promise<Call["status"]>;
  getEnrichment(id: string): Promise<Enrichment | null>;
}

export function candidateView(record: CandidateRecord, call?: Call | null, enrichment?: Enrichment | null): Candidate {
  return {
    ...record,
    latestCall: call ? {
      id: call.id,
      status: call.status,
      created_at: call.created_at,
      outcome: call.post_call?.call_outcome ?? null,
      technical_score: call.post_call?.technical_score ?? null,
      judge_score: call.judge?.technical_score ?? null,
      recommendation: call.post_call?.recommendation ?? null,
      needs_review: call.judge?.agreement === "needs_review",
    } : null,
    priority: enrichment ? { score: enrichment.priority_score, reasons: enrichment.priority_reasons } : null,
  };
}

export class MemoryRepository implements Repository {
  protected candidates: CandidateRecord[];
  protected calls: Call[];
  protected enrichments = new Map<string, Enrichment>();

  constructor(candidates = demoCandidates, calls = demoCalls) {
    this.candidates = structuredClone(candidates);
    this.calls = structuredClone(calls);
  }

  async listCandidates() {
    return Promise.all(this.candidates.map((candidate) => this.view(candidate)));
  }

  async getCandidate(id: string) {
    const candidate = this.candidates.find((item) => item.id === id);
    return candidate ? this.view(candidate) : null;
  }

  async createCandidate(input: CreateCandidateRequest) {
    const candidate = {
      id: randomUUID(), created_at: new Date().toISOString(), phone: input.phone,
      name: input.name ?? null, college: input.college ?? null, city: input.city ?? null,
      graduation_year: input.graduation_year ?? null, github_url: input.github_url ?? null,
      linkedin_url: input.linkedin_url ?? null,
    };
    this.candidates.push(candidate);
    return candidateView(candidate);
  }

  async candidateCalls(id: string) {
    return this.calls.filter((call) => call.candidate_id === id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
  }

  async getCall(id: string) {
    return this.calls.find((call) => call.id === id) ?? null;
  }

  async createOutboundCall(candidateId: string, mode: CallRequest["mode"]) {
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
    if (call.status !== "ended") {
      call.callkaro_call_sid = sid;
      call.status = status;
    }
    return call.status;
  }

  async getEnrichment(id: string): Promise<Enrichment | null> {
    return this.enrichments.get(id) ?? null;
  }

  private async view(candidate: CandidateRecord) {
    const [calls, enrichment] = await Promise.all([this.candidateCalls(candidate.id), this.getEnrichment(candidate.id)]);
    return candidateView(candidate, calls[0], enrichment);
  }
}

const state = globalThis as typeof globalThis & { callKaroDemo?: MemoryRepository };
export function repository(): Repository {
  if (featureFlags().demo) return state.callKaroDemo ??= new MemoryRepository();
  return new SupabaseRepository(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
}
