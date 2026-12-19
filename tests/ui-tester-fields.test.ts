import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TesterFields, type TesterForm } from "@/components/call/tester-fields";
import type { SettingsResponse } from "@/lib/contract";

const settings: SettingsResponse = {
  flags: { judge: false, enrichment: false, liveCalls: false, demo: false },
  testPhoneMasked: "•••• 1234", testCallCountryCodes: ["+91"], resumeMaxBytes: 4 * 1024 * 1024,
};
const form = { phoneText: "•••• 1234", usingDefault: true, masked: "•••• 1234", name: "", consent: true, canConsent: true, supported: true, resume: null,
  setPhone() {}, useDefault() {}, setName() {}, setConsent() {}, setResume() {} } as unknown as TesterForm;
const consentInput = (html: string) => html.match(/<input[^>]*id="t-consent"[^>]*>/)![0];

describe("TesterFields consent checkbox", () => {
  it("is enabled when idle", () => {
    expect(consentInput(renderToStaticMarkup(createElement(TesterFields, { form, settings, showResume: false })))).not.toContain("disabled");
  });
  it("is locked while the dialog is placing calls, so consent cannot be withdrawn mid-flight", () => {
    expect(consentInput(renderToStaticMarkup(createElement(TesterFields, { form, settings, showResume: false, disabled: true })))).toContain("disabled");
  });
  it("is locked when no usable destination is shown", () => {
    const f = { ...form, canConsent: false } as TesterForm;
    expect(consentInput(renderToStaticMarkup(createElement(TesterFields, { form: f, settings, showResume: false })))).toContain("disabled");
  });
});
