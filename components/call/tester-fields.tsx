"use client";
import { useState } from "react";
import type { SettingsResponse } from "@/lib/contract";
import { limitsCopy, looksE164, TEST_CONSENT, testCallFields, testFormState } from "@/lib/ui/test-call";
import { Checkbox } from "@/components/ui/toggle";
import { PrivacyLine, ResumeDropzone, StagedResume } from "@/components/resume/resume-parts";

export type TesterForm = ReturnType<typeof useTesterForm>;

/** State for the "call any number" test form. The phone starts as the masked server default, which is sent as "omit phone". */
export function useTesterForm(settings: SettingsResponse | null, opts: { resume?: boolean } = {}) {
  const masked = settings?.testPhoneMasked ?? null;
  const [typed, setTyped] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [consentFor, setConsentFor] = useState<string | null>(null);
  const [resume, setResume] = useState<File | null>(null);
  const st = testFormState({ typed, masked, demo: settings?.flags.demo ?? false, codes: settings?.testCallCountryCodes, consentFor, settingsLoaded: !!settings, supported: settings?.testCallCountryCodes !== undefined });
  const { phoneText, usingDefault, phoneOk, countryProblem, phone } = st;
  const supported = !settings || settings.testCallCountryCodes !== undefined;
  return {
    phoneText, setPhone: setTyped, useDefault: () => setTyped(null), usingDefault, masked,
    name, setName, consent: st.consent, setConsent: (v: boolean) => setConsentFor(v && st.canConsent ? st.dest : null), canConsent: st.canConsent, supported, resume, setResume: opts.resume === false ? () => {} : setResume,
    phone, phoneOk, countryProblem, ready: st.ready,
    /** Request fields for the API. Name and phone are left out when empty. */
    payload: () => {
      if (!st.consent) throw new Error("Test calls need consent for the shown number.");
      return testCallFields({ phone, name });
    },
  };
}

const input = "t-body h-10 w-full rounded-lg border border-line-strong bg-surface px-3 placeholder:text-ink-3 focus:border-ink focus:outline-none disabled:opacity-60";

export function TesterFields({ form, settings, disabled, showName = true, showResume = true, resumeError, resumeBusy, idPrefix = "t" }: {
  form: TesterForm; settings: SettingsResponse | null; disabled?: boolean; showName?: boolean; showResume?: boolean;
  resumeError?: string | null; resumeBusy?: boolean; idPrefix?: string;
}) {
  const phoneErr = form.countryProblem ? "This country code is not allowed for test calls."
    : !form.usingDefault && form.phoneText.trim() && !looksE164(form.phoneText) ? "Use international format, for example +919876543210." : null;
  return (
    <div className="space-y-3.5">
      <div>
        <label htmlFor={`${idPrefix}-phone`} className="t-small-m mb-1 block text-ink-2">Phone number to ring</label>
        <input id={`${idPrefix}-phone`} type="tel" inputMode="tel" autoComplete="off" value={form.phoneText} disabled={disabled}
          placeholder="+919876543210" aria-invalid={!!phoneErr} aria-describedby={`${idPrefix}-phone-hint`}
          onChange={(e) => form.setPhone(e.target.value)} className={`${input} ${phoneErr ? "border-bad" : ""}`} />
        <p id={`${idPrefix}-phone-hint`} className={`t-small mt-1 ${phoneErr ? "text-bad" : "text-ink-3"}`}>
          {phoneErr ?? (form.usingDefault && form.masked ? "Default test phone. Type another number to change it." : "International format with country code.")}{" "}
          {!phoneErr && !form.usingDefault && form.masked && (
            <button type="button" className="cursor-pointer underline" onClick={form.useDefault} disabled={disabled}>Use default</button>
          )}
        </p>
        {settings && limitsCopy(settings.testCallCountryCodes) && <p className="t-small mt-1 text-ink-3">{limitsCopy(settings.testCallCountryCodes)}</p>}
      </div>
      {showName && (
        <div>
          <label htmlFor={`${idPrefix}-name`} className="t-small-m mb-1 block text-ink-2">Name (optional)</label>
          <input id={`${idPrefix}-name`} value={form.name} maxLength={300} placeholder="Who is taking the call" disabled={disabled}
            onChange={(e) => form.setName(e.target.value)} className={input} />
        </div>
      )}
      {showResume && (
        <div>
          {form.resume ? (
            <>
              <div className="t-small-m mb-1 text-ink-2">Resume (PDF, optional)</div>
              <StagedResume file={form.resume} onRemove={() => form.setResume(null)} disabled={disabled} />
              {resumeBusy && <p role="status" className="t-small mt-1.5 text-ink-3">Reading and summarising. This can take a few seconds.</p>}
              {resumeError && <p role="alert" className="t-small mt-1.5 text-bad">{resumeError}</p>}
            </>
          ) : (
            <ResumeDropzone compact onFile={form.setResume} busy={false} error={resumeError} />
          )}
          <PrivacyLine />
        </div>
      )}
      {!form.supported && <p role="alert" className="t-small rounded-lg bg-warn-soft px-3.5 py-2.5 text-warn">This server does not support custom test numbers yet. Test calls are disabled.</p>}
      <Checkbox id={`${idPrefix}-consent`} checked={form.consent} onChange={form.setConsent} disabled={disabled || !form.canConsent}>{TEST_CONSENT}</Checkbox>
    </div>
  );
}
