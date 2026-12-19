import { describe, expect, it, vi } from "vitest";
import { runTestCall, type TestFlowDeps, type TestFlowState } from "@/lib/ui/test-flow";

const file = (name: string) => new File(["%PDF"], name, { type: "application/pdf" });
const placed = { callId: "c1", status: "queued" } as const;

function setup(over: Partial<TestFlowDeps> = {}) {
  let n = 0;
  const deps = {
    createProfile: vi.fn(async () => ({ candidateId: `p${++n}` })),
    uploadResume: vi.fn(async () => ({})),
    deleteResume: vi.fn(async () => ({})),
    placeCall: vi.fn(async () => placed),
    ...over,
  } as unknown as TestFlowDeps;
  const state: TestFlowState = { profile: null, uploaded: null };
  return { deps, state };
}
const run = (s: ReturnType<typeof setup>, o: { phone?: string; resume?: File | null; cancelled?: () => boolean } = {}) =>
  runTestCall(s.deps, s.state, { fields: { consent: true, ...(o.phone ? { phone: o.phone } : {}) }, resume: o.resume ?? null, dialKey: "k" },
    { cancelled: o.cancelled ?? (() => false) });

describe("runTestCall", () => {
  it("creates the profile before uploading, then dials with consent", async () => {
    const s = setup();
    const out = await run(s, { phone: "+919876543210", resume: file("a.pdf") });
    expect(out).toMatchObject({ kind: "placed", reportId: "p1" });
    expect(s.deps.uploadResume).toHaveBeenCalledWith("p1", expect.any(File));
    expect(vi.mocked(s.deps.placeCall).mock.calls[0][1]).toMatchObject({ mode: "test", consent: true, phone: "+919876543210" });
  });

  it("never dials when cancelled while the profile is being created", async () => {
    let cancelled = false;
    const s = setup({ createProfile: vi.fn(async () => { cancelled = true; return { candidateId: "p1" }; }) });
    expect(await run(s, { cancelled: () => cancelled })).toEqual({ kind: "cancelled" });
    expect(s.deps.placeCall).not.toHaveBeenCalled();
    expect(s.deps.uploadResume).not.toHaveBeenCalled();
  });

  it("never dials when cancelled mid-upload", async () => {
    let cancelled = false;
    const s = setup({ uploadResume: vi.fn(async () => { cancelled = true; return {}; }) });
    expect(await run(s, { resume: file("a.pdf"), cancelled: () => cancelled })).toEqual({ kind: "cancelled" });
    expect(s.deps.placeCall).not.toHaveBeenCalled();
  });

  it("uses a new profile for a new destination before any upload", async () => {
    const s = setup();
    await run(s, { phone: "+919876543210", resume: file("a.pdf") });
    await run(s, { phone: "+919876543211", resume: file("b.pdf") });
    expect(vi.mocked(s.deps.uploadResume).mock.calls.map((c) => c[0])).toEqual(["p1", "p2"]);
    expect(s.deps.createProfile).toHaveBeenCalledTimes(2);
  });

  it("reuses the profile for the same destination and does not upload the same file twice", async () => {
    const s = setup({ placeCall: vi.fn().mockRejectedValueOnce(new Error("limit")).mockResolvedValue(placed) });
    const f = file("a.pdf");
    await expect(run(s, { phone: "+919876543210", resume: f })).rejects.toThrow("limit");
    await run(s, { phone: "+919876543210", resume: f });
    expect(s.deps.createProfile).toHaveBeenCalledTimes(1);
    expect(s.deps.uploadResume).toHaveBeenCalledTimes(1);
  });

  it("deletes a removed resume from the profile before retrying", async () => {
    const s = setup({ placeCall: vi.fn().mockRejectedValueOnce(new Error("limit")).mockResolvedValue(placed) });
    await expect(run(s, { resume: file("a.pdf") })).rejects.toThrow();
    await run(s, { resume: null });
    expect(s.deps.deleteResume).toHaveBeenCalledWith("p1");
    expect(s.state.uploaded).toBeNull();
    // Without a prior upload nothing is deleted.
    const fresh = setup();
    await run(fresh);
    expect(fresh.deps.deleteResume).not.toHaveBeenCalled();
  });

  it("does not dial if the resume cannot be removed or uploaded", async () => {
    const s = setup({ uploadResume: vi.fn().mockRejectedValue(new Error("bad pdf")) });
    expect(await run(s, { resume: file("a.pdf") })).toMatchObject({ kind: "resume_failed" });
    expect(s.deps.placeCall).not.toHaveBeenCalled();
    const d = setup({ placeCall: vi.fn().mockRejectedValueOnce(new Error("x")), deleteResume: vi.fn().mockRejectedValue(new Error("nope")) });
    await expect(run(d, { resume: file("a.pdf") })).rejects.toThrow();
    expect(await run(d, { resume: null })).toMatchObject({ kind: "resume_failed" });
    expect(d.deps.placeCall).toHaveBeenCalledTimes(1);
  });

  it("deletes on retry when an upload failed with an unknown outcome", async () => {
    const s = setup({ uploadResume: vi.fn().mockRejectedValueOnce(new Error("response lost")) });
    expect(await run(s, { resume: file("a.pdf") })).toMatchObject({ kind: "resume_failed" });
    await run(s, { resume: null });
    expect(s.deps.deleteResume).toHaveBeenCalledWith("p1");
    expect(s.deps.placeCall).toHaveBeenCalledTimes(1);
  });

  it("re-uploads the same file after an ambiguous failed replace", async () => {
    const s = setup();
    const f = file("a.pdf");
    await run(s, { resume: f });
    s.state.dirty = true;
    await run(s, { resume: f });
    expect(s.deps.uploadResume).toHaveBeenCalledTimes(2);
  });

  it("uses a fresh profile when the tester name changes", async () => {
    const s = setup();
    const go = (name?: string) => runTestCall(s.deps, s.state, { fields: { consent: true, ...(name ? { name } : {}) }, resume: null, dialKey: "k" }, { cancelled: () => false });
    await go("Asha");
    await go(undefined);
    expect(s.deps.createProfile).toHaveBeenCalledTimes(2);
    expect(vi.mocked(s.deps.createProfile).mock.calls[1][0]).toEqual({});
  });

  describe("uncertain dial outcome", () => {
    const lost = Object.assign(new Error("network"), { status: 0 });
    const go = (s: ReturnType<typeof setup>, name?: string) =>
      runTestCall(s.deps, s.state, { fields: { consent: true, phone: "+919876543210", ...(name ? { name } : {}) }, resume: null, dialKey: "k" }, { cancelled: () => false });

    it("pins the profile and fields so a corrected name cannot create a second call", async () => {
      const s = setup({ placeCall: vi.fn().mockRejectedValueOnce(lost).mockResolvedValue(placed) });
      await expect(go(s, "Asha")).rejects.toBe(lost);
      await go(s, "Asha K");
      expect(s.deps.createProfile).toHaveBeenCalledTimes(1);
      const calls = vi.mocked(s.deps.placeCall).mock.calls;
      expect(calls[1][0]).toBe("p1");
      expect(calls[1][1]).toMatchObject({ name: "Asha" });
      expect(calls[1][2]).toBe("k");
      expect(s.state.pinned).toBeNull();
    });
    it("allows name corrections after a definite rejection", async () => {
      const s = setup({ placeCall: vi.fn().mockRejectedValueOnce(Object.assign(new Error("limit"), { status: 429 })).mockResolvedValue(placed) });
      await expect(go(s, "Asha")).rejects.toThrow("limit");
      expect(s.state.pinned).toBeFalsy();
      await go(s, "Asha K");
      expect(s.deps.createProfile).toHaveBeenCalledTimes(2);
    });
    it("stays pinned through repeated uncertain failures", async () => {
      const s = setup({ placeCall: vi.fn().mockRejectedValue(Object.assign(new Error("x"), { status: 503 })) });
      await expect(go(s)).rejects.toThrow();
      await expect(go(s, "Other")).rejects.toThrow();
      expect(s.state.pinned).toBeTruthy();
      expect(s.deps.createProfile).toHaveBeenCalledTimes(1);
    });
  });
});
