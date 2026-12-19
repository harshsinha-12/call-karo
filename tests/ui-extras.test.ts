import { describe, expect, it } from "vitest";
import { RESUME_MAX_BYTES, resumeErrorMessage, validateResumeFile } from "@/lib/ui/resume";
import { countryAllowed, limitsCopy, looksE164, normalizePhone, testCallErrorMessage } from "@/lib/ui/test-call";
import { PHONE_CHANGED } from "@/lib/ui/batch";

describe("validateResumeFile", () => {
  const pdf = { name: "cv.pdf", size: 1000, type: "application/pdf" };
  it("accepts a normal PDF and a PDF with no mime type", () => {
    expect(validateResumeFile(pdf)).toBeNull();
    expect(validateResumeFile({ ...pdf, type: "" })).toBeNull();
  });
  it("rejects non-PDF, empty and oversized files", () => {
    expect(validateResumeFile({ ...pdf, name: "cv.docx", type: "application/msword" })).toMatch(/PDF/);
    expect(validateResumeFile({ ...pdf, size: 0 })).toMatch(/empty/);
    expect(validateResumeFile({ ...pdf, size: RESUME_MAX_BYTES + 1 })).toMatch(/5 MB/);
    expect(validateResumeFile({ ...pdf, size: RESUME_MAX_BYTES })).toBeNull();
  });
});

describe("resumeErrorMessage", () => {
  it("has specific copy for known codes and falls back to the server message", () => {
    expect(resumeErrorMessage("no_extractable_text")).toMatch(/scan/);
    expect(resumeErrorMessage("resume_unconfigured")).toMatch(/not set up/);
    expect(resumeErrorMessage("invalid_pdf")).toMatch(/PDF/);
    expect(resumeErrorMessage("resume_too_large")).toMatch(/5 MB/);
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
    expect(limitsCopy(["+91"])).toBe("India (+91) numbers only. Up to 3 test calls per number per day.");
    expect(limitsCopy(["+91", "+44", "+999"])).toBe("India (+91), UK (+44) and +999 numbers only. Up to 3 test calls per number per day.");
    expect(limitsCopy(undefined)).toBe("Up to 3 test calls per number per day.");
  });
});

describe("testCallErrorMessage", () => {
  it("maps every known code to specific copy", () => {
    expect(testCallErrorMessage({ code: "test_country_not_allowed" })).toMatch(/country/);
    expect(testCallErrorMessage({ code: "invalid_test_phone" })).toMatch(/cannot receive/);
    expect(testCallErrorMessage({ code: "test_destination_limit", status: 429 })).toMatch(/this number/i);
    expect(testCallErrorMessage({ code: "test_destination_changed" })).toMatch(/new profile/);
    expect(testCallErrorMessage({ code: "test_call_unconfigured" })).toMatch(/own number/);
    expect(testCallErrorMessage({ code: "test_daily_limit", status: 429 })).toMatch(/across all numbers/);
    expect(testCallErrorMessage({ code: "test_destination_conflict", status: 409 })).toMatch(/live applicant/);
    expect(testCallErrorMessage({ code: "test_consent_required" })).toMatch(/agree/);
    expect(testCallErrorMessage({ code: "phone_changed" })).toBe(PHONE_CHANGED);
  });
  it("keeps the server message for unknown codes and explains bare 429s", () => {
    expect(testCallErrorMessage({ code: "x", status: 500, message: "boom" })).toBe("boom");
    expect(testCallErrorMessage({ status: 429 })).toMatch(/limit/);
  });
});

import { testFormState } from "@/lib/ui/test-call";
import { saveEnrichment } from "@/lib/ui/settings";
import type { SettingsResponse } from "@/lib/contract";
import { vi } from "vitest";

describe("testFormState (consent and number gating)", () => {
  const base = { typed: null, masked: "•••• 1234", demo: false, codes: ["+91"], consent: false, settingsLoaded: true };
  it("keeps the call locked until consent is ticked, even with a valid number", () => {
    expect(testFormState(base).ready).toBe(false);
    expect(testFormState({ ...base, consent: true }).ready).toBe(true);
  });
  it("uses the server default (omits phone) while the masked value is untouched", () => {
    const s = testFormState({ ...base, consent: true });
    expect(s.usingDefault).toBe(true);
    expect(s.phone).toBeUndefined();
    expect(testFormState({ ...base, typed: "•••• 1234", consent: true }).usingDefault).toBe(true);
  });
  it("locks without a default or valid typed number, and when the country is not allowed", () => {
    expect(testFormState({ ...base, masked: null, consent: true }).ready).toBe(false);
    expect(testFormState({ ...base, masked: null, demo: true, consent: true }).ready).toBe(true);
    expect(testFormState({ ...base, typed: "98765", consent: true }).ready).toBe(false);
    const us = testFormState({ ...base, typed: "+1 415 555 0100", consent: true });
    expect(us.ready).toBe(false);
    expect(us.countryProblem).toBe(true);
    const ok = testFormState({ ...base, typed: "+91 98765 43210", consent: true });
    expect(ok.ready).toBe(true);
    expect(ok.phone).toBe("+919876543210");
  });
  it("waits for settings", () => {
    expect(testFormState({ ...base, consent: true, settingsLoaded: false }).ready).toBe(false);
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
