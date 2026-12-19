import "server-only";
import { z } from "zod";
import type { Call } from "./contract";
import { HttpError } from "./http";
import { SupabaseRepository } from "./supabase-repository";

type LimitResult = "reserved" | "cooldown" | "cap_reached";
const local = { day: "", count: 0, lastAttempt: new Map<string, number>() };

function reserveLocally(key: string, cap: number, now: Date): LimitResult {
  const day = now.toISOString().slice(0, 10);
  if (local.day !== day) {
    local.day = day;
    local.count = 0;
  }
  const timestamp = now.getTime();
  if (timestamp - (local.lastAttempt.get(key) ?? -Infinity) < 60000) return "cooldown";
  if (local.count >= cap) return "cap_reached";
  for (const [callKey, attemptedAt] of local.lastAttempt) {
    if (timestamp - attemptedAt >= 60000) local.lastAttempt.delete(callKey);
  }
  local.count += 1;
  local.lastAttempt.set(key, timestamp);
  return "reserved";
}

export async function reserveJudgeAttempt(call: Pick<Call, "id" | "callkaro_call_sid">) {
  const cap = z.coerce.number().int().nonnegative().max(2147483647)
    .safeParse(process.env.JUDGE_DAILY_CAP?.trim() || "30");
  if (!cap.success) throw new HttpError(503, "judge_limit_unconfigured", "Configure a valid judge daily cap.");

  const key = call.callkaro_call_sid ? `sid:${call.callkaro_call_sid}` : `id:${call.id}`;
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: serviceKey } = process.env;
  let result: LimitResult;
  if (url && serviceKey) {
    result = await new SupabaseRepository(url, serviceKey).reserveJudgeAttempt(key, cap.data);
  } else if (process.env.VERCEL === "1") {
    throw new HttpError(503, "judge_limit_unconfigured", "Hosted judging requires Supabase to enforce the shared budget.");
  } else {
    result = reserveLocally(key, cap.data, new Date());
  }

  if (result === "cooldown") throw new HttpError(429, "judge_cooldown", "Wait one minute between attempts on the same call.");
  if (result === "cap_reached") throw new HttpError(429, "judge_cap_reached", "Today's judge cap has been reached.");
}
