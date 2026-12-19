import "server-only";
import { parsePhoneNumberFromString } from "libphonenumber-js/max";
import { e164Schema } from "./contract";
import { HttpError } from "./http";

export function maskTestPhone(phone: string) {
  return `•••• ${phone.slice(-4)}`;
}

export function testCallCountryCodes() {
  const configured = process.env.TEST_CALL_COUNTRY_CODES ?? "+91";
  return [...new Set(configured.split(",").map((code) => code.trim()))].filter((code) => /^\+[1-9]\d{0,2}$/.test(code));
}

export function testCallDailyCap() {
  const configured = process.env.TEST_CALL_DAILY_CAP ?? "30";
  const cap = Number(configured);
  if (!/^\d+$/.test(configured.trim()) || !Number.isInteger(cap) || cap > 2147483647) {
    throw new HttpError(503, "test_call_unconfigured", "Configure a valid daily test call limit.");
  }
  return cap;
}

export function testDestination(phone: string | undefined, demo: boolean) {
  const fallback = process.env.TEST_PHONE_NUMBER?.trim();
  if (!phone && !fallback && demo) return null;

  const candidate = e164Schema.safeParse(phone ?? fallback);
  const parsed = candidate.success ? parsePhoneNumberFromString(candidate.data, { extract: false }) : undefined;
  if (!parsed?.isValid() || parsed.number !== candidate.data) {
    if (!phone) throw new HttpError(503, "test_call_unconfigured", "Configure a valid default test number or enter your phone.");
    throw new HttpError(422, "invalid_test_phone", "Enter a valid mobile or landline test number.");
  }
  if (!testCallCountryCodes().includes(`+${parsed.countryCallingCode}`)) {
    if (!phone) throw new HttpError(503, "test_call_unconfigured", "The default test number is outside the allowed country codes.");
    throw new HttpError(422, "test_country_not_allowed", "The country code is not allowed for test calls.");
  }
  const type = parsed.getType();
  if (type !== "MOBILE" && type !== "FIXED_LINE" && type !== "FIXED_LINE_OR_MOBILE") {
    if (!phone) throw new HttpError(503, "test_call_unconfigured", "The default test number must be a mobile or landline number.");
    throw new HttpError(422, "invalid_test_phone", "Only mobile or landline numbers are allowed for test calls.");
  }
  return parsed.number;
}
