import { describe, expect, it, vi } from "vitest";
import { batchSignature, noOutcomeLabel, shouldPoll, isInFlight } from "@/lib/ui/candidates";
import { buildPatch, keepKeyAfter, PHONE_CHANGED, runBatch } from "@/lib/ui/batch";

const ids = ["a", "b", "c"].map((id) => ({ id }));

describe("runBatch", () => {
  it("dials the frozen list in order and sends confirm only for live", async () => {
    const place = vi.fn().mockResolvedValue({});
    const out = await runBatch(ids, place, "live", () => false);
    expect(Object.keys(out)).toEqual(["a", "b", "c"]);
    expect(place.mock.calls.map((c) => c[0])).toEqual(["a", "b", "c"]);
    expect(place.mock.calls[0][1]).toEqual({ mode: "live", confirm: true });
    const test = vi.fn().mockResolvedValue({});
    await runBatch(ids, test, "test", () => false, undefined, undefined, { consent: true, phone: "+919876543210" });
    expect(test.mock.calls[0][1]).toEqual({ mode: "test", consent: true, phone: "+919876543210" });
  });

  it("checks the cancel flag before every dial", async () => {
    let stop = false;
    const place = vi.fn(async () => { stop = true; });
    const out = await runBatch(ids, place, "live", () => stop);
    expect(place).toHaveBeenCalledTimes(1);
    expect(Object.keys(out)).toEqual(["a"]);
  });

  it("is unaffected by later changes to the source list (snapshot)", async () => {
    const source = [{ id: "a" }, { id: "b" }];
    const frozen = [...source];
    const place = vi.fn(async () => { source.splice(0, source.length, { id: "z" }); });
    const out = await runBatch(frozen, place, "live", () => false);
    expect(Object.keys(out)).toEqual(["a", "b"]);
  });

  it("records a failure and keeps going", async () => {
    const place = vi.fn().mockRejectedValueOnce(new Error("rate limited")).mockResolvedValue({});
    const out = await runBatch(ids, place, "test", () => false, undefined, undefined, { consent: true });
    expect(out.a).toEqual({ state: "failed", message: "rate limited" });
    expect(out.b).toEqual({ state: "queued" });
  });
});

describe("Test mode consent", () => {
  it("never dials a Test call without consent, and fails every item visibly", async () => {
    const place = vi.fn().mockResolvedValue({});
    const out = await runBatch(ids, place, "test", () => false);
    expect(place).not.toHaveBeenCalled();
    expect(Object.values(out)).toHaveLength(3);
    for (const r of Object.values(out)) expect(r).toMatchObject({ state: "failed", code: "test_consent_required" });
  });
  it("sends consent: true on every Test dial", async () => {
    const place = vi.fn().mockResolvedValue({});
    await runBatch(ids, place, "test", () => false, undefined, undefined, { consent: true });
    for (const c of place.mock.calls) expect(c[1]).toMatchObject({ mode: "test", consent: true });
  });
  it("leaves the live body unchanged", async () => {
    const place = vi.fn().mockResolvedValue({});
    await runBatch(ids, place, "live", () => false);
    expect(place.mock.calls[0][1]).toEqual({ mode: "live", confirm: true });
  });
});

describe("buildPatch", () => {
  const before = { name: "A", phone: "+12025550100", college: "X", graduation_year: 2026, city: "Pune", github_url: "https://github.com/a", linkedin_url: null };
  it("omits unchanged fields and sends null for cleared ones", () => {
    const patch = buildPatch(before, { name: "A", phone: "+12025550100", college: "", graduation_year: "", city: "Pune", github_url: "", linkedin_url: "" },
      { name: "A", phone: "+12025550100" });
    expect(patch).toEqual({ college: null, graduation_year: null, github_url: null });
  });
  it("sends the parsed value for edits", () => {
    const patch = buildPatch(before, { name: "A", phone: "+12025550100", college: "X", graduation_year: "2027", city: "Pune", github_url: "https://github.com/a", linkedin_url: "https://linkedin.com/in/a" },
      { graduation_year: 2027, linkedin_url: "https://linkedin.com/in/a" });
    expect(patch).toEqual({ graduation_year: 2027, linkedin_url: "https://linkedin.com/in/a" });
  });
});

describe("phone_changed and idempotency", () => {
  it("stops the batch on phone_changed and never dials later applicants", async () => {
    const place = vi.fn(async (id: string) => {
      if (id === "b") throw Object.assign(new Error("x"), { status: 409, code: "phone_changed" });
    });
    const out = await runBatch(ids, place, "live", () => false);
    expect(place.mock.calls.map((c) => c[0])).toEqual(["a", "b"]);
    expect(out.c).toBeUndefined();
    expect(out.b).toMatchObject({ state: "failed", code: "phone_changed", message: PHONE_CHANGED });
  });

  it("sends a distinct valid Idempotency-Key per dial", async () => {
    const place = vi.fn().mockResolvedValue({});
    await runBatch(ids, place, "test", () => false, undefined, undefined, { consent: true });
    const keys = place.mock.calls.map((c) => c[2] as string);
    expect(new Set(keys).size).toBe(3);
    for (const k of keys) expect(k).toMatch(/^[A-Za-z0-9._:-]{1,128}$/);
  });

  it("keeps the key only for network and server errors", () => {
    expect(keepKeyAfter({ status: 0 })).toBe(true);
    expect(keepKeyAfter({ status: 503 })).toBe(true);
    expect(keepKeyAfter({ status: 409 })).toBe(false);
    expect(keepKeyAfter({ status: 429 })).toBe(false);
  });
});

describe("confirmation binding, reuse and polling", () => {
  it("guard stops the batch before dialing when an applicant changed", async () => {
    const place = vi.fn().mockResolvedValue({});
    const out = await runBatch(ids, place, "live", () => false, undefined, (id) => (id === "b" ? PHONE_CHANGED : null));
    expect(place.mock.calls.map((c) => c[0])).toEqual(["a"]);
    expect(out.b).toMatchObject({ state: "failed", code: "phone_changed" });
    expect(out.c).toBeUndefined();
  });

  it("signature changes when ids or phones change", () => {
    const a = [{ id: "a", phone: "+911" }];
    expect(batchSignature(a)).not.toBe(batchSignature([{ id: "a", phone: "+912" }]));
    expect(batchSignature(a)).not.toBe(batchSignature([{ id: "b", phone: "+911" }]));
    expect(batchSignature(a)).toBe(batchSignature([{ id: "a", phone: "+911" }]));
  });

  it("does not report a reused finished call as placed", async () => {
    const place = vi.fn().mockResolvedValue({ status: "ended" });
    const out = await runBatch([{ id: "a" }], place, "test", () => false, undefined, undefined, { consent: true });
    expect(out.a).toMatchObject({ state: "failed", code: "reused" });
  });

  it("labels ended calls with no outcome", () => {
    expect(noOutcomeLabel({ status: "ended", outcome: null })).toBe("Ended - no result");
    expect(noOutcomeLabel({ status: "queued", outcome: null })).toBe("Calling");
    expect(noOutcomeLabel({ status: "failed", outcome: null })).toBe("Failed");
    expect(isInFlight({ status: "ended" })).toBe(false);
  });

  it("polls only fresh in-flight calls outside demo", () => {
    const now = Date.parse("2026-12-18T12:00:00Z");
    const fresh = { status: "queued" as const, created_at: "2026-12-18T11:58:00Z" };
    const stale = { status: "pending" as const, created_at: "2026-12-18T11:00:00Z" };
    expect(shouldPoll([fresh], false, now)).toBe(true);
    expect(shouldPoll([fresh], true, now)).toBe(false);
    expect(shouldPoll([stale, null], false, now)).toBe(false);
    expect(shouldPoll([{ ...fresh, status: "ended" as never }], false, now)).toBe(false);
  });
});
