import { describe, expect, it } from "vitest";
import { formatLimit, resumeErrorMessage, validateResumeFile } from "@/lib/ui/resume";
import { countryAllowed, limitsCopy, looksE164, normalizePhone, testCallErrorMessage } from "@/lib/ui/test-call";
import { PHONE_CHANGED } from "@/lib/ui/batch";

describe("validateResumeFile", () => {
  const pdf = { name: "cv.pdf", size: 1000, type: "application/pdf" };
  it("accepts a normal PDF and a PDF with no mime type", () => {
    expect(validateResumeFile(pdf, 1e6)).toBeNull();
    expect(validateResumeFile({ ...pdf, type: "" }, 1e6)).toBeNull();
  });
  it("rejects non-PDF, empty and oversized files using the limit from settings", () => {
    const max = 4 * 1024 * 1024;
    expect(validateResumeFile({ ...pdf, name: "cv.docx", type: "application/msword" }, max)).toMatch(/PDF/);
    expect(validateResumeFile({ ...pdf, size: 0 }, max)).toMatch(/empty/);
    expect(validateResumeFile({ ...pdf, size: max + 1 }, max)).toMatch(/4 MB/);
    expect(validateResumeFile({ ...pdf, size: max }, max)).toBeNull();
    expect(validateResumeFile({ ...pdf, size: max + 1 }, 5 * 1024 * 1024)).toBeNull();
  });
  it("formats the limit", () => {
    expect(formatLimit(4 * 1024 * 1024)).toBe("4 MB");
    expect(formatLimit(1.5 * 1024 * 1024)).toBe("1.5 MB");
  });
});

describe("resumeErrorMessage", () => {
  it("has specific copy for known codes and falls back to the server message", () => {
    expect(resumeErrorMessage("no_extractable_text")).toMatch(/scan/);
    expect(resumeErrorMessage("resume_unconfigured")).toMatch(/not set up/);
    expect(resumeErrorMessage("invalid_pdf")).toMatch(/PDF/);
    expect(resumeErrorMessage("resume_failed")).toMatch(/Try again/);
    expect(resumeErrorMessage("weird", "Server says no")).toBe("Server says no");
    expect(resumeErrorMessage("weird")).toMatch(/Try again/);
  });
});

describe("phone helpers", () => {
  it("normalises and validates E.164", () => {
    expect(normalizePhone("+91 98765-43210")).toBe("+919876543210");
    expect(looksE164("+91 98765 43210")).toBe(true);
    expect(looksE164("9876543210")).toBe(false);
    expect(looksE164("+0123456789")).toBe(false);
    expect(looksE164("+91")).toBe(false);
    expect(looksE164("")).toBe(false);
  });
  it("checks allowed country codes", () => {
    expect(countryAllowed("+91 98765 43210", ["+91"])).toBe(true);
    expect(countryAllowed("+14155550100", ["+91"])).toBe(false);
    expect(countryAllowed("+14155550100", [])).toBe(true);
    expect(countryAllowed("+14155550100", undefined)).toBe(true);
  });
  it("describes limits", () => {
    expect(limitsCopy(["+91"])).toBe("India (+91) numbers only.");
    expect(limitsCopy(["+91", "+44", "+999"])).toBe("India (+91), UK (+44) and +999 numbers only.");
    expect(limitsCopy(undefined)).toBe("");
  });
});

describe("testCallErrorMessage", () => {
  it("maps every known code to specific copy", () => {
    expect(testCallErrorMessage({ code: "test_country_not_allowed" })).toMatch(/country/);
    expect(testCallErrorMessage({ code: "invalid_test_phone" })).toMatch(/cannot receive/);
    expect(testCallErrorMessage({ code: "test_destination_changed" })).toMatch(/new profile/);
    expect(testCallErrorMessage({ code: "test_call_unconfigured" })).toMatch(/own number/);
    expect(testCallErrorMessage({ code: "test_daily_limit", status: 429 })).toMatch(/across all numbers/);
    expect(testCallErrorMessage({ code: "test_destination_conflict", status: 409 })).toMatch(/database has not been updated/);
    expect(testCallErrorMessage({ code: "test_consent_required" })).toMatch(/agree/);
    expect(testCallErrorMessage({ code: "phone_changed" })).toBe(PHONE_CHANGED);
  });
  it("keeps the server message for unknown codes and explains bare 429s", () => {
    expect(testCallErrorMessage({ code: "x", status: 500, message: "boom" })).toBe("boom");
    expect(testCallErrorMessage({ status: 429 })).toMatch(/limit/);
  });
});

import { testCallFields, testFormState } from "@/lib/ui/test-call";
import { saveEnrichment } from "@/lib/ui/settings";
import type { SettingsResponse } from "@/lib/contract";
import { vi } from "vitest";

describe("testFormState (consent bound to the shown destination)", () => {
  const base = { typed: null, masked: "•••• 1234", demo: false, codes: ["+91"], consentFor: null as string | null, settingsLoaded: true };
  const ok = { ...base, consentFor: "default:•••• 1234" };
  it("keeps the call locked until consent is ticked, even with a valid number", () => {
    expect(testFormState(base).ready).toBe(false);
    expect(testFormState(ok).ready).toBe(true);
  });
  it("drops consent when the destination changes, to or from the default", () => {
    expect(testFormState({ ...ok, typed: "+91 98765 43210" }).consent).toBe(false);
    const typedConsent = { ...base, typed: "+91 98765 43210", consentFor: "+919876543210" };
    expect(testFormState(typedConsent).ready).toBe(true);
    expect(testFormState({ ...typedConsent, typed: "+91 98765 43211" }).ready).toBe(false);
    expect(testFormState({ ...typedConsent, typed: null }).ready).toBe(false);
    // Same number written differently is the same destination.
    expect(testFormState({ ...typedConsent, typed: "+91-98765-43210" }).ready).toBe(true);
  });
  it("uses the server default (omits phone) while the masked value is untouched", () => {
    expect(testFormState(ok).phone).toBeUndefined();
    expect(testFormState({ ...ok, typed: "•••• 1234" }).usingDefault).toBe(true);
  });
  it("locks without a default or valid typed number, and when the country is not allowed", () => {
    expect(testFormState({ ...ok, masked: null }).ready).toBe(false);
    expect(testFormState({ ...ok, masked: null, demo: true, consentFor: "default:" }).ready).toBe(true);
    expect(testFormState({ ...base, typed: "98765", consentFor: "98765" }).ready).toBe(false);
    const us = testFormState({ ...base, typed: "+1 415 555 0100", consentFor: "+14155550100" });
    expect(us.ready).toBe(false);
    expect(us.countryProblem).toBe(true);
    const good = testFormState({ ...base, typed: "+91 98765 43210", consentFor: "+919876543210" });
    expect(good.ready).toBe(true);
    expect(good.phone).toBe("+919876543210");
  });
  it("only accepts consent once settings and a usable destination are shown", () => {
    expect(testFormState({ ...base, settingsLoaded: false, masked: null }).canConsent).toBe(false);
    expect(testFormState({ ...base, masked: null }).canConsent).toBe(false);
    expect(testFormState(base).canConsent).toBe(true);
    expect(testFormState({ ...base, typed: "+1 415 555 0100" }).canConsent).toBe(false);
  });
  it("does not carry consent given before the default was visible onto the default that loads later", () => {
    const early = testFormState({ ...base, masked: null, settingsLoaded: false });
    const later = testFormState({ ...base, consentFor: early.dest });
    expect(later.consent).toBe(false);
    expect(later.ready).toBe(false);
  });
  it("waits for settings and for server support", () => {
    expect(testFormState({ ...ok, settingsLoaded: false }).ready).toBe(false);
    expect(testFormState({ ...ok, supported: false }).ready).toBe(false);
  });
});

describe("testCallFields", () => {
  it("always carries literal consent and only the fields that are set", () => {
    expect(testCallFields({})).toEqual({ consent: true });
    expect(testCallFields({ phone: "+919876543210", name: "  Asha " })).toEqual({ phone: "+919876543210", name: "Asha", consent: true });
  });
});

describe("saveEnrichment (optimistic toggle)", () => {
  const before: SettingsResponse = { flags: { judge: true, enrichment: false, liveCalls: false, demo: false }, testPhoneMasked: null, enrichmentAvailable: true };
  it("applies the new value at once, then the server answer", async () => {
    const seen: boolean[] = [];
    const server = { ...before, flags: { ...before.flags, enrichment: true } };
    const err = await saveEnrichment(before, true, async () => server, (s) => seen.push(s.flags.enrichment));
    expect(err).toBeNull();
    expect(seen).toEqual([true, true]);
  });
  it("rolls back and returns the error on failure", async () => {
    const seen: boolean[] = [];
    const err = await saveEnrichment(before, true, vi.fn().mockRejectedValue(new Error("Monid is not configured")), (s) => seen.push(s.flags.enrichment));
    expect(err).toBe("Monid is not configured");
    expect(seen).toEqual([true, false]);
  });
});

describe("uploadResume MIME type", () => {
  it("sends application/pdf for a .pdf with an empty File.type, keeping the filename", async () => {
    const { api } = await import("@/lib/ui/api");
    const sent: FormData[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init: RequestInit) => {
      sent.push(init.body as FormData);
      return new Response(JSON.stringify({ filename: "cv.pdf", summary: { headline: null, education: { college: null, year: null }, experience: [], projects: [], skills: [], probe_topics: [] }, updatedAt: "2026-12-19T00:00:00+05:30" }), { status: 200 });
    }));
    await api.uploadResume("id", new File(["%PDF"], "cv.pdf", { type: "" }));
    const part = sent[0].get("file") as File;
    expect(part.type).toBe("application/pdf");
    expect(part.name).toBe("cv.pdf");
    vi.unstubAllGlobals();
  });
});
