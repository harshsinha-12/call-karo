import { PHONE_CHANGED } from "@/lib/ui/batch";

export const TEST_CONSENT =
  "This is my own number and I agree to receive an automated AI interview call, which will be recorded.";

const E164 = /^\+[1-9]\d{6,14}$/;

/** Strips spaces, dashes and brackets people paste in. Keeps a leading plus. */
export function normalizePhone(input: string): string {
  return input.replace(/[\s\-().]/g, "");
}
export const looksE164 = (input: string): boolean => E164.test(normalizePhone(input));

export type TestLimits = { countries: { code: string; name: string }[]; perNumberPerDay: number; perDay?: number };

/** One-line summary of what is allowed, for example "India (+91) numbers only. Up to 3 test calls per number per day." */
export function limitsCopy(l: TestLimits): string {
  const names = l.countries.map((c) => `${c.name} (${c.code})`);
  const where = names.length === 0 ? "" : names.length === 1 ? `${names[0]} numbers only.` : `${names.slice(0, -1).join(", ")} and ${names.at(-1)} numbers only.`;
  const per = `Up to ${l.perNumberPerDay} test ${l.perNumberPerDay === 1 ? "call" : "calls"} per number per day.`;
  return [where, per].filter(Boolean).join(" ");
}

/** True when the number starts with one of the allowed country codes. Empty list means no restriction is known. */
export function countryAllowed(phone: string, countries: { code: string }[]): boolean {
  if (!countries.length) return true;
  const p = normalizePhone(phone);
  return countries.some((c) => p.startsWith(c.code));
}

const TEST_CALL_ERRORS: Record<string, string> = {
  country_not_allowed: "Test calls are not available for this country code. Use a number from an allowed country.",
  test_rate_limited: "This number has reached its daily limit for test calls. Try again tomorrow, or use another number you own.",
  test_daily_limit: "The daily limit for test calls across all numbers has been reached. Try again tomorrow.",
  test_destination_conflict: "This number belongs to a live applicant. Test calls cannot ring a real applicant. Use your own number.",
  consent_required: "Confirm that this is your number and that you agree to the recorded call.",
  phone_changed: PHONE_CHANGED,
  network: "Could not reach the server. Check your connection and try again.",
};

/** Maps an API error to the copy shown in the test call dialog. Falls back to the server message. */
export function testCallErrorMessage(e: { status?: number; code?: string; message?: string }): string {
  const code = e.code ?? "";
  const known = TEST_CALL_ERRORS[code];
  if (known) return known;
  // A bare 429 is still a limit, even if the server used a code we do not know yet.
  if (e.status === 429) return e.message || "Test call limit reached. Try again later.";
  return e.message || "Could not place the call.";
}
