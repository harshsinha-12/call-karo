import "server-only";
import { z } from "zod";
import { callResponseSchema } from "./contract";
import { HttpError } from "./http";

export const callSidSchema = z.string().trim().min(1).max(256);
const outboundResponse = z.union([
  z.object({ status: z.literal("done"), call_sid: callSidSchema }).transform((result) => result.call_sid),
  z.object({ status: z.literal("success"), call_id: callSidSchema }).transform((result) => result.call_id),
]);

export const outboundReservationSchema = z.discriminatedUnion("kind", [
  callResponseSchema.extend({ kind: z.literal("created") }),
  callResponseSchema.extend({ kind: z.literal("reused") }),
  z.object({ kind: z.literal("rate_limited") }),
  z.object({ kind: z.literal("candidate_phone_changed") }),
  // Only returned by a database without migration 20261219100400.
  z.object({ kind: z.literal("test_destination_conflict") }),
  z.object({ kind: z.literal("test_destination_changed") }),
  z.object({ kind: z.literal("test_daily_limit") }),
]);
export type OutboundReservation = z.infer<typeof outboundReservationSchema>;
export type OutboundDialTarget = { expectedPhone: string; testNumber: string | null; testDailyCap?: number; consent?: true };

export class CallKaroError extends HttpError {
  constructor(readonly rejected: boolean) {
    super(502, "callkaro_error", rejected ? "CallKaro rejected the request."
      : "CallKaro did not confirm the request. Check call history before retrying.");
  }
}

export function callKaroConfig(env = process.env) {
  const apiKey = env.CALLKARO_API_KEY?.trim();
  const agentId = env.CALLKARO_AGENT_ID?.trim();
  if (!apiKey || !agentId) throw new HttpError(503, "callkaro_unconfigured", "CallKaro is not configured.");
  return { apiKey, agentId };
}

export async function startOutboundCall(
  config: ReturnType<typeof callKaroConfig>,
  input: { to_number: string; metadata: Record<string, string | number>; language?: string },
) {
  let response: Response;
  try {
    response = await fetch("https://api.callkaro.ai/call/outbound", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-KEY": config.apiKey },
      body: JSON.stringify({ ...input, agent_id: config.agentId }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new CallKaroError(false);
  }

  if (!response.ok) throw new CallKaroError(response.status >= 400 && response.status < 500 && response.status !== 408);
  const data: unknown = await response.json().catch(() => null);
  const result = outboundResponse.safeParse(data);
  if (!result.success) {
    throw new CallKaroError(z.object({ status: z.literal("error") }).safeParse(data).success);
  }
  return result.data;
}
