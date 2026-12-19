import { PHONE_CHANGED } from "@/lib/ui/batch";

export const TEST_CONSENT =
  "This is my own number and I agree to receive an automated AI interview call, which will be recorded.";

const E164 = /^\+[1-9]\d{6,14}$/;

/** Strips spaces, dashes and brackets people paste in. Keeps a leading plus. */
export function normalizePhone(input: string): string {
  return input.replace(/[\s\-().]/g, "");
}
export const looksE164 = (input: string): boolean => E164.test(normalizePhone(input));

const COUNTRY_NAMES: Record<string, string> = { "+91": "India", "+1": "US and Canada", "+44": "UK", "+61": "Australia", "+65": "Singapore", "+971": "UAE" };

/** One-line summary of what is allowed, for example "India (+91) numbers only." Empty when no restriction is known. */
export function limitsCopy(codes: readonly string[] | undefined): string {
  const names = (codes ?? []).map((c) => (COUNTRY_NAMES[c] ? `${COUNTRY_NAMES[c]} (${c})` : c));
  return names.length === 0 ? "" : names.length === 1 ? `${names[0]} numbers only.` : `${names.slice(0, -1).join(", ")} and ${names.at(-1)} numbers only.`;
}

/** True when the number starts with one of the allowed dial codes. No list means no restriction is known. */
export function countryAllowed(phone: string, codes: readonly string[] | undefined): boolean {
  if (!codes?.length) return true;
  const p = normalizePhone(phone);
  return codes.some((c) => p.startsWith(c));
}

const TEST_CALL_ERRORS: Record<string, string> = {
  test_country_not_allowed: "Test calls are not available for this country code. Use a number from an allowed country.",
  invalid_test_phone: "This number cannot receive test calls. Check it and use a standard mobile number.",
  test_daily_limit: "The daily limit for test calls across all numbers has been reached. Try again tomorrow.",
  test_destination_conflict: "This number is saved on an applicant, and the database has not been updated to allow test calls to it yet.",
  test_consent_required: "Confirm that this is your number and that you agree to the recorded call.",
  test_destination_changed: "The number changed after the test profile was created. Start the call again to create a new profile.",
  test_call_unconfigured: "No default test number is set on the server. Enter your own number.",
  test_profile_only: "This test profile can only be used for test calls.",
  phone_changed: PHONE_CHANGED,
  network: "Could not reach the server. Check your connection and try again.",
};

/** Maps an API error to the copy shown in the test call dialog. Falls back to the server message. */
export function testCallErrorMessage(e: { status?: number; code?: string; message?: string }): string {
  const known = TEST_CALL_ERRORS[e.code ?? ""];
  if (known) return known;
  // A bare 429 is still a limit, even if the server used a code we do not know yet.
  if (e.status === 429) return e.message || "Test call limit reached. Try again later.";
  return e.message || "Could not place the call.";
}

export type TestFields = { phone?: string; name?: string; consent: true };

/** Request fields for a Test call. Consent is always literal true here: callers must not build a Test body any other way. */
export function testCallFields(i: { phone?: string; name?: string }): TestFields {
  const name = i.name?.trim();
  return { ...(i.phone ? { phone: i.phone } : {}), ...(name ? { name } : {}), consent: true };
}

/** Consent is tied to one destination. "default" stands for the server's configured number. */
/** The default key includes the masked number shown, so consent cannot carry over to a default that was not visible yet. */
export const destinationKey = (usingDefault: boolean, phoneText: string) => (usingDefault ? `default:${phoneText}` : normalizePhone(phoneText));

/** Everything the test form needs to decide whether the call button unlocks. Pure so it can be tested. */
export function testFormState(i: {
  typed: string | null; masked: string | null; demo: boolean; codes?: readonly string[];
  /** The destination the consent box was ticked for, or null when unticked. */
  consentFor: string | null; settingsLoaded: boolean; supported?: boolean;
}) {
  const phoneText = i.typed ?? i.masked ?? "";
  // Leaving the masked default untouched means "omit phone" so the server uses its configured number.
  const usingDefault = i.typed === null || (i.masked !== null && i.typed === i.masked);
  const valid = looksE164(phoneText);
  const countryProblem = !usingDefault && valid && !countryAllowed(phoneText, i.codes);
  const phoneOk = usingDefault ? !!i.masked || i.demo : valid && !countryProblem;
  const dest = destinationKey(usingDefault, phoneText);
  // Changing the number, or switching to or from the default, silently drops consent given for the old one.
  const consent = i.consentFor !== null && i.consentFor === dest;
  /** Consent can only be given once settings loaded and the shown destination is usable. */
  const canConsent = i.settingsLoaded && (i.supported ?? true) && phoneOk;
  return {
    phoneText, usingDefault, countryProblem, phoneOk, dest, consent, canConsent,
    phone: usingDefault ? undefined : normalizePhone(phoneText),
    ready: i.settingsLoaded && (i.supported ?? true) && phoneOk && consent,
  };
}
