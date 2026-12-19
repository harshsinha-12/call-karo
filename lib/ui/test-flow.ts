import type { CallResponse } from "@/lib/contract";
import { keepKeyAfter } from "@/lib/ui/batch";
import type { TestFields } from "@/lib/ui/test-call";

export type TestFlowDeps = {
  createProfile: (body: { phone?: string; name?: string }) => Promise<{ candidateId: string }>;
  uploadResume: (id: string, file: File) => Promise<unknown>;
  deleteResume: (id: string) => Promise<unknown>;
  placeCall: (id: string, body: { mode: "test" } & TestFields, key: string) => Promise<CallResponse>;
};
/** Survives retries inside one open dialog. */
/** `dirty` means an upload failed with an unknown outcome, so the profile may hold a resume the form no longer has. */
export type TestFlowState = { profile: { key: string; id: string } | null; uploaded: File | null; dirty?: boolean;
  /** Set when a dial ended with an unknown outcome. Retries reuse this profile and these fields until the outcome is known. */
  pinned?: { id: string; fields: TestFields } | null };
export type TestFlowResult =
  | { kind: "placed"; reportId: string; res: CallResponse }
  | { kind: "cancelled" }
  | { kind: "resume_failed"; error: unknown };

/**
 * Test call sequence: resolve the profile for THIS destination, sync its resume, then dial.
 * The profile is resolved before any upload, so a PDF never lands on another number's profile.
 * `cancelled` is checked after every await, so closing the dialog mid-way never dials.
 * Profile and dial errors throw; resume errors come back as a result so the form can show them inline.
 */
export async function runTestCall(
  deps: TestFlowDeps, state: TestFlowState,
  input: { fields: TestFields; resume: File | null; dialKey: string },
  hooks: { cancelled: () => boolean; step?: (s: "profile" | "resume" | "call") => void },
): Promise<TestFlowResult> {
  if (state.pinned) {
    // The earlier dial may have gone through. Redial exactly the same thing with the same key, never a changed profile or name.
    const { id, fields } = state.pinned;
    hooks.step?.("call");
    try {
      const res = await deps.placeCall(id, { mode: "test", ...fields }, input.dialKey);
      state.pinned = null;
      return { kind: "placed", reportId: id, res };
    } catch (error) {
      if (!keepKeyAfter(error)) state.pinned = null;
      throw error;
    }
  }
  const { fields } = input;
  // Name is part of the key: the server falls back to a stored name when the form omits it, so an edited name needs a fresh profile.
  const key = `${fields.phone ?? "default"}|${fields.name ?? ""}`;
  hooks.step?.("profile");
  let id: string;
  if (state.profile?.key === key) id = state.profile.id;
  else {
    const created = await deps.createProfile({ ...(fields.phone ? { phone: fields.phone } : {}), ...(fields.name ? { name: fields.name } : {}) });
    state.profile = { key, id: created.candidateId };
    state.uploaded = null;
    state.dirty = false;
    id = created.candidateId;
  }
  if (hooks.cancelled()) return { kind: "cancelled" };

  if (!input.resume && (state.uploaded || state.dirty)) {
    // Removed after an earlier attempt uploaded it: take it off the profile before dialing.
    try { await deps.deleteResume(id); state.uploaded = null; state.dirty = false; }
    catch (error) { return { kind: "resume_failed", error }; }
    if (hooks.cancelled()) return { kind: "cancelled" };
  }
  if (input.resume && (state.uploaded !== input.resume || state.dirty)) {
    hooks.step?.("resume");
    try { await deps.uploadResume(id, input.resume); state.uploaded = input.resume; state.dirty = false; }
    catch (error) {
      // The server may have stored the file even though the response was lost or an error came back.
      state.dirty = true;
      return { kind: "resume_failed", error }; }
    if (hooks.cancelled()) return { kind: "cancelled" };
  }
  hooks.step?.("call");
  try {
    const res = await deps.placeCall(id, { mode: "test", ...fields }, input.dialKey);
    return { kind: "placed", reportId: id, res };
  } catch (error) {
    if (keepKeyAfter(error)) state.pinned = { id, fields };
    throw error;
  }
}
