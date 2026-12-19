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
    expect(countryAllowed("+919876543210", [{ code: "+91" }])).toBe(true);
    expect(countryAllowed("+14155550100", [{ code: "+91" }])).toBe(false);
    expect(countryAllowed("+14155550100", [])).toBe(true);
  });
  it("describes limits", () => {
    expect(limitsCopy({ countries: [{ code: "+91", name: "India" }], perNumberPerDay: 3 }))
      .toBe("India (+91) numbers only. Up to 3 test calls per number per day.");
    expect(limitsCopy({ countries: [{ code: "+91", name: "India" }, { code: "+1", name: "US" }], perNumberPerDay: 1 }))
      .toBe("India (+91) and US (+1) numbers only. Up to 1 test call per number per day.");
  });
});

describe("testCallErrorMessage", () => {
  it("maps every known code to specific copy", () => {
    expect(testCallErrorMessage({ code: "country_not_allowed" })).toMatch(/country/);
    expect(testCallErrorMessage({ code: "test_rate_limited", status: 429 })).toMatch(/this number/i);
    expect(testCallErrorMessage({ code: "test_daily_limit", status: 429 })).toMatch(/across all numbers/);
    expect(testCallErrorMessage({ code: "test_destination_conflict", status: 409 })).toMatch(/live applicant/);
    expect(testCallErrorMessage({ code: "consent_required" })).toMatch(/agree/);
    expect(testCallErrorMessage({ code: "phone_changed" })).toBe(PHONE_CHANGED);
  });
  it("keeps the server message for unknown codes and explains bare 429s", () => {
    expect(testCallErrorMessage({ code: "x", status: 500, message: "boom" })).toBe("boom");
    expect(testCallErrorMessage({ status: 429 })).toMatch(/limit/);
  });
});
