import "server-only";
import { z } from "zod";
import { outboundReservationSchema, type OutboundDialTarget } from "./callkaro";
import { ingestionSchema, type EndedCall, type WebhookMatch } from "./call-ended";
import {
  callListItemSchema, callSchema, callStatusSchema, candidateRecordSchema, candidateSchema, enrichmentSchema, resumeSchema,
  type CallRequest, type CreateCandidateRequest, type Enrichment, type UpdateCandidateRequest,
} from "./contract";
import { enrichmentReservationSchema, type EnrichmentSources } from "./monid";
import type { StoredResume } from "./resume";
import type { JudgeUpdate } from "./judge";
import type { Call } from "./contract";
import type { Repository } from "./repository";

function databaseResult<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) throw new Error("Unexpected data from Supabase");
  return result.data;
}

export class SupabaseRepository implements Repository {
  private readonly root: URL;

  constructor(url: string, private readonly key: string) {
    this.root = new URL("/rest/v1/", url);
  }

  private async request(path: string, query: Record<string, string>, options: RequestInit = {}): Promise<unknown> {
    const url = new URL(path, this.root);
    url.search = new URLSearchParams(query).toString();
    const headers = new Headers(options.headers);
    headers.set("apikey", this.key);
    if (!this.key.startsWith("sb_secret_")) headers.set("Authorization", `Bearer ${this.key}`);
    if (options.body) headers.set("Content-Type", "application/json");

    const response = await fetch(url, {
      ...options, headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw new Error(`Supabase request failed with HTTP ${response.status}`);
    // Minimal writes can succeed with an empty body even when the status is 201.
    const body = await response.text();
    return body === "" ? null : JSON.parse(body);
  }

  private async rows<T>(path: string, schema: z.ZodType<T>, filters: Record<string, string>): Promise<T[]> {
    return databaseResult(z.array(schema), await this.request(path, filters));
  }

  private async allRows<T extends { id: string }>(path: string, schema: z.ZodType<T>, filters: Record<string, string>) {
    const result: T[] = [];
    let cursor: string | undefined;
    for (;;) {
      const page: T[] = await this.rows(path, schema, {
        ...filters, order: "id.asc", limit: "500", ...(cursor ? { id: `gt.${cursor}` } : {}),
      });
      if (!page.length) return result;
      result.push(...page);
      cursor = page[page.length - 1].id;
    }
  }

  async getEnrichmentSetting() {
    const [setting] = await this.rows("app_settings", z.object({ value: z.boolean() }), {
      key: "eq.enrichment", select: "value",
    });
    return setting?.value ?? null;
  }

  async setEnrichmentSetting(value: boolean) {
    await this.request("app_settings", { on_conflict: "key" }, {
      method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ key: "enrichment", value, updated_at: new Date().toISOString() }),
    });
  }

  async getResume(id: string) {
    const [resume] = await this.rows("candidate_resumes", resumeSchema, {
      candidate_id: `eq.${id}`, select: "filename,summary,updatedAt:updated_at",
    });
    return resume ?? null;
  }

  async saveResume(id: string, resume: StoredResume) {
    const { filename, summary, updatedAt, extractedText, byteSize } = resume;
    await this.request("candidate_resumes", { on_conflict: "candidate_id" }, {
      method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({
        candidate_id: id, filename, summary, updated_at: updatedAt, extracted_text: extractedText, byte_size: byteSize,
      }),
    });
  }

  async deleteResume(id: string) {
    await this.request("candidate_resumes", { candidate_id: `eq.${id}` }, { method: "DELETE" });
  }

  listCandidates() {
    return this.allRows("candidate_summaries", candidateSchema, {});
  }

  async getCandidate(id: string) {
    const [candidate] = await this.rows("screening_profiles", candidateSchema, { id: `eq.${id}` });
    return candidate ?? null;
  }

  async createCandidate(input: CreateCandidateRequest, selfTest = false) {
    const result = await this.request("candidates", {}, {
      method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ ...input, self_test: selfTest }),
    });
    const [candidate] = databaseResult(z.tuple([candidateRecordSchema]), result);
    return { ...candidate, latestCall: null, priority: null };
  }

  async updateCandidate(id: string, patch: UpdateCandidateRequest) {
    return databaseResult(z.boolean(), await this.rpc("update_screening_candidate", { target_id: id, patch }));
  }

  listCalls(mode?: CallRequest["mode"]) {
    return this.allRows("call_list", callListItemSchema, mode ? { mode: `eq.${mode}` } : {});
  }

  async candidateCalls(id: string) {
    const calls = await this.allRows("calls", callSchema, { candidate_id: `eq.${id}` });
    return calls.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id.localeCompare(a.id));
  }

  async getCall(id: string) {
    const [call] = await this.rows("calls", callSchema, { id: `eq.${id}` });
    return call ?? null;
  }

  async getCallBySid(sid: string) {
    const [call] = await this.rows("calls", callSchema, { callkaro_call_sid: `eq.${sid}` });
    return call ?? null;
  }

  async allowDashboardLogin(key: string, consume: boolean, fallbackKey: string | null) {
    return databaseResult(z.boolean(), await this.rpc("allow_dashboard_login", {
      target_key: key, consume, fallback_key: fallbackKey,
    }));
  }

  async reserveJudgeAttempt(key: string) {
    return databaseResult(z.discriminatedUnion("status", [
      z.object({ status: z.literal("reserved") }),
      z.object({ status: z.literal("cooldown"), retry_after_seconds: z.number().int().positive() }),
    ]), await this.rpc("reserve_judge_attempt", { target_key: key }));
  }

  async saveJudge(call: Pick<Call, "id" | "callkaro_call_sid">, update: JudgeUpdate) {
    await this.rpc("save_call_judge", {
      target_id: call.id, provider_sid: call.callkaro_call_sid, attempted_at: update.attemptedAt,
      result: update.judge, error_message: update.error,
    });
  }

  async beginOutboundCall(candidateId: string, mode: CallRequest["mode"], key: string | null, target: OutboundDialTarget) {
    if (mode === "test") {
      return databaseResult(outboundReservationSchema, await this.rpc("begin_test_call", {
        target_id: candidateId, request_key: key, expected_phone: target.expectedPhone,
        test_number: target.testNumber, consent: target.consent, daily_cap: target.testDailyCap,
      }));
    }
    return databaseResult(outboundReservationSchema, await this.rpc("begin_outbound_call", {
      target_id: candidateId, call_mode: mode, request_key: key,
      expected_phone: target.expectedPhone, test_number: target.testNumber,
    }));
  }

  async settleOutboundCall(id: string, sid: string | null, status: "queued" | "failed") {
    return databaseResult(callStatusSchema, await this.rpc("settle_outbound_call", {
      target_id: id, provider_sid: sid, new_status: status,
    }));
  }

  async ingestEndedCall(input: EndedCall, match: WebhookMatch) {
    return databaseResult(ingestionSchema, await this.rpc("ingest_ended_call", {
      payload: input, target_id: match.callId, metadata_candidate_id: match.candidateId,
    }));
  }

  async reserveEnrichment(id: string, cap: number, sources: EnrichmentSources) {
    return databaseResult(enrichmentReservationSchema, await this.rpc("reserve_profile_enrichment", {
      target_id: id, daily_cap: cap, sources,
    }));
  }

  async finishEnrichment(id: string, leaseId: string, result: Enrichment | null) {
    const verifiedResult = result ? {
      ...result,
      github: result.github ? { ...result.github, personal_account_verified: true } : null,
      linkedin: result.linkedin ? { ...result.linkedin, personal_profile_verified: true } : null,
    } : null;
    return databaseResult(z.boolean(), await this.rpc("finish_profile_enrichment", {
      target_id: id, reservation_id: leaseId, result: verifiedResult,
    }));
  }

  private rpc(name: string, args: Record<string, unknown>) {
    return this.request(`rpc/${name}`, {}, { method: "POST", body: JSON.stringify(args) });
  }

  async getEnrichment(id: string) {
    const [enrichment] = await this.rows("verified_enrichments", enrichmentSchema, { candidate_id: `eq.${id}` });
    return enrichment ?? null;
  }
}
