import type { CallRequest, Candidate, UpdateCandidateRequest } from "@/lib/contract";

export type BatchResult = { state: "queued" } | { state: "failed"; message: string };

/**
 * Dials a frozen list one by one. `cancelled` is checked before EVERY dial, so a stop
 * request never lets another call go out. Returns results keyed by candidate id.
 */
export async function runBatch(
  batch: readonly Pick<Candidate, "id">[],
  place: (id: string, body: CallRequest) => Promise<unknown>,
  mode: "test" | "live",
  cancelled: () => boolean,
  onResult?: (id: string, r: BatchResult) => void,
): Promise<Record<string, BatchResult>> {
  const out: Record<string, BatchResult> = {};
  for (const { id } of batch) {
    if (cancelled()) break;
    let r: BatchResult;
    try {
      await place(id, mode === "live" ? { mode, confirm: true } : { mode });
      r = { state: "queued" };
    } catch (e) {
      r = { state: "failed", message: e instanceof Error ? e.message : "Failed." };
    }
    out[id] = r;
    onResult?.(id, r);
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
