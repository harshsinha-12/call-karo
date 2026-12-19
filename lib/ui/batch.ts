import { reusedFinishedCall, REUSED_MESSAGE } from "@/lib/ui/candidates";
import type { TestFields } from "@/lib/ui/test-call";
import type { CallRequest, Candidate, UpdateCandidateRequest } from "@/lib/contract";

export type BatchResult = { state: "queued" } | { state: "failed"; message: string; code?: string };

export const PHONE_CHANGED = "This applicant's phone number changed. Review the details and try again.";

export const newDialKey = () => `dial-${crypto.randomUUID()}`;

/**
 * A key is reused only when retrying the same action after an unknown outcome (network failure or 5xx).
 * Any definite answer, including 409 phone_changed, ends the action so the next click gets a fresh key.
 */
export function keepKeyAfter(error: unknown): boolean {
  const status = (error as { status?: number } | null)?.status;
  return status === 0 || (typeof status === "number" && status >= 500);
}

/**
 * Dials a frozen list one by one, one fresh Idempotency-Key per dial. A 409 phone_changed stops the whole batch. `cancelled` is checked before EVERY dial, so a stop
 * request never lets another call go out. Returns results keyed by candidate id.
 */
export async function runBatch(
  batch: readonly Pick<Candidate, "id">[],
  place: (id: string, body: CallRequest, idempotencyKey?: string) => Promise<unknown>,
  mode: "test" | "live",
  cancelled: () => boolean,
  onResult?: (id: string, r: BatchResult) => void,
  /** Runs right before each dial. Return a message to stop the batch without dialing (for example, the applicant changed). */
  guard?: (id: string) => string | null,
  /** Required for Test mode: destination, optional name and the literal consent. Without it nothing is dialed. */
  test?: TestFields,
): Promise<Record<string, BatchResult>> {
  const out: Record<string, BatchResult> = {};
  if (mode === "test" && test?.consent !== true) {
    // Never send a Test call without the tester's consent. Every item fails visibly instead.
    for (const { id } of batch) {
      const r: BatchResult = { state: "failed", code: "test_consent_required", message: "Confirm consent for the number shown before placing test calls." };
      out[id] = r;
      onResult?.(id, r);
    }
    return out;
  }
  for (const { id } of batch) {
    if (cancelled()) break;
    const blocked = guard?.(id);
    if (blocked) {
      const r: BatchResult = { state: "failed", code: "phone_changed", message: blocked };
      out[id] = r;
      onResult?.(id, r);
      break;
    }
    let r: BatchResult;
    try {
      const res = await place(id, mode === "live" ? { mode, confirm: true } : { mode, ...test! }, newDialKey());
      const status = (res as { status?: string } | null)?.status;
      r = status && reusedFinishedCall(status) ? { state: "failed", code: "reused", message: REUSED_MESSAGE } : { state: "queued" };
    } catch (e) {
      const code = (e as { code?: string } | null)?.code;
      r = { state: "failed", code, message: code === "phone_changed" ? PHONE_CHANGED : e instanceof Error ? e.message : "Failed." };
    }
    out[id] = r;
    onResult?.(id, r);
    if (r.state === "failed" && r.code === "phone_changed") break;
  }
  return out;
}

export const EDITABLE = ["name", "phone", "college", "graduation_year", "city", "github_url", "linkedin_url"] as const;

/** Only changed fields. A cleared optional field is an explicit null so PATCH removes it. */
export function buildPatch(
  before: Pick<Candidate, (typeof EDITABLE)[number]>,
  values: Record<string, string | undefined>,
  parsed: Record<string, unknown>,
): UpdateCandidateRequest {
  const patch: Record<string, unknown> = {};
  for (const key of EDITABLE) {
    const was = before[key] == null ? "" : String(before[key]);
    const now = values[key]?.trim() ?? "";
    if (was === now) continue;
    patch[key] = now === "" ? null : parsed[key];
  }
  return patch as UpdateCandidateRequest;
}
