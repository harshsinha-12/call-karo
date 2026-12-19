import "server-only";
import type { Call } from "./contract";
import { HttpError } from "./http";
import { SupabaseRepository } from "./supabase-repository";

const lastAttempt = new Map<string, number>();

function reserveLocally(key: string) {
  const timestamp = Date.now();
  const retryAfterSeconds = Math.ceil(((lastAttempt.get(key) ?? -Infinity) + 60000 - timestamp) / 1000);
  if (retryAfterSeconds > 0) return { status: "cooldown" as const, retry_after_seconds: retryAfterSeconds };
  for (const [callKey, attemptedAt] of lastAttempt) {
    if (timestamp - attemptedAt >= 60000) lastAttempt.delete(callKey);
  }
  lastAttempt.set(key, timestamp);
  return { status: "reserved" as const };
}

export async function reserveJudgeAttempt(call: Pick<Call, "id" | "callkaro_call_sid">) {
  const key = call.callkaro_call_sid ? `sid:${call.callkaro_call_sid}` : `id:${call.id}`;
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: serviceKey } = process.env;
  if ((!url || !serviceKey) && process.env.VERCEL === "1") {
    throw new HttpError(503, "judge_unconfigured", "Hosted judging requires Supabase for the shared per-call cooldown.");
  }

  const result = url && serviceKey
    ? await new SupabaseRepository(url, serviceKey).reserveJudgeAttempt(key)
    : reserveLocally(key);
  if (result.status === "cooldown") {
    throw new HttpError(429, "judge_cooldown", "Wait before judging this call again.", result.retry_after_seconds);
  }
}
