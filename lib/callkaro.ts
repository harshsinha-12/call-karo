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
  constructor(readonly rejected: boolean, reason?: string | null) {
    super(502, "callkaro_error", !rejected ? "CallKaro did not confirm the request. Check call history before retrying."
      : reason ? `CallKaro rejected the request: ${reason}` : "CallKaro rejected the request.");
  }
}

const rejectionSchema = z.object({
  message: z.unknown(), detail: z.unknown(), error: z.unknown(),
}).partial();

/**
 * CallKaro's own short explanation for a refusal, safe to show in the dashboard, or null.
 * Only a short plain sentence gets through. Anything that could carry a key, a number, an address,
 * a link or a raw payload is dropped whole rather than partly redacted.
 */
export function rejectionReason(body: unknown, secrets: readonly string[] = []): string | null {
  const parsed = rejectionSchema.safeParse(body);
  if (!parsed.success) return null;
  const { message, detail, error } = parsed.data;
  const nested = z.object({ message: z.string() }).safeParse(error);
  const found = [message, detail, error, nested.success ? nested.data.message : null]
    .find((value): value is string => typeof value === "string" && value.trim() !== "");
  if (!found) return null;
  const text = found.replace(/\s+/g, " ").trim();
  if (text.length > 120 || !/^[A-Za-z0-9 .,:;!?'()&/+-]+$/.test(text)) return null;
  // Links, long digit runs (phone numbers) and long mixed tokens (keys, ids).
  if (/:\/\/|www\.|(?:\d[ ()+.-]*){7,}|(?=[A-Za-z0-9+/-]*\d)[A-Za-z0-9+/-]{16,}|[A-Za-z0-9+/]{32,}/.test(text)) return null;
  if (secrets.some((secret) => secret && text.includes(secret))) return null;
  return text;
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

  const data: unknown = await response.json().catch(() => null);
  const secrets = [config.apiKey, config.agentId];
  if (!response.ok) {
    const rejected = response.status >= 400 && response.status < 500 && response.status !== 408;
    throw new CallKaroError(rejected, rejected ? rejectionReason(data, secrets) : null);
  }
  const result = outboundResponse.safeParse(data);
  if (!result.success) {
    const rejected = z.object({ status: z.literal("error") }).safeParse(data).success;
    throw new CallKaroError(rejected, rejected ? rejectionReason(data, secrets) : null);
  }
  return result.data;
}
