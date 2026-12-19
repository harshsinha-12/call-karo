# Screener extras API

All endpoints below require dashboard authentication. Responses use the same JSON error envelope as the existing API, `{error: {code, message}}`. Shared schemas and error statuses are in [lib/contract.ts](../lib/contract.ts).

## Settings

- `GET /api/settings` returns the existing flags plus `enrichmentAvailable`, `testCallCountryCodes` (country dial codes such as `["+91"]`), and `testPhoneMasked` (masked default destination or null). With a Monid key and persistent storage, `flags.enrichment` reflects the saved setting, or the deployment default if unset. Demo always reports enrichment off and unavailable.
- `resumeMaxBytes` is the effective PDF file size limit in bytes. It defaults to 4194304 (4 MiB) and can be changed with `RESUME_MAX_BYTES`, up to 5242880 (5 MiB).
- `PATCH /api/settings` accepts `{enrichment: boolean}` and returns the same object as GET. Returns 503 `enrichment_unavailable` in demo mode or without a Monid key.
- Candidate lists, detail, and the enrichment endpoint use the effective flag. The Monid daily cap still applies.

## Test calls

1. `POST /api/test-profiles` accepts `{phone?: string, name?: string}` and returns 201 `{candidateId}`. Omit phone to select the configured default. The profile stays out of applicant lists, filters, rankings, and live calls. The test call history links to the profile. In candidate detail, a profile with `self_test: true` returns a masked `phone`, such as `•••• 1234`. Keep using the phone from the form for explicit destinations, or omit it again to use the default.
2. Optionally upload a PDF to `POST /api/candidates/{candidateId}/resume` using the same upload endpoint as applicants.
3. `POST /api/candidates/{candidateId}/call` accepts `{mode: "test", phone?: string, name?: string, consent: true}`. Use the same destination as in step 1. For an explicit destination pass the same E.164 phone in both requests. When using the default, omit it in both. Name on the call overrides the test profile name. The call response and `Idempotency-Key` retry semantics stay the same. The call detail also exposes nullable `test_consent` and `test_consent_at` fields for auditing.

The candidate call endpoint still accepts Test mode on existing applicant IDs. Test calls linked to an applicant use only the supplied tester name and no applicant resume or personal metadata. Live calls retain the existing confirmation and configuration guards.

Consent must be literally true (400 `test_consent_required` for omitted or false). Malformed E.164 returns 400 `invalid_request`. Unsupported or premium destinations return 422 `invalid_test_phone` or `test_country_not_allowed`. The fallback must be usable in persistent mode (503 `test_call_unconfigured`). A test number may match a live applicant's phone. 403 `test_destination_conflict` is only returned by a database that has not applied `20261219100400_test_call_applicant_number.sql`. A test profile destination mismatch returns 409 `test_destination_changed`; create a new profile if the tester changes the phone. Attempts to call a test profile in Live mode, edit it as an applicant, or enrich it return 403 `test_profile_only` once the route's feature guards pass. In addition to the existing per-minute limit, 429 `test_daily_limit` means the UTC-day global limit was reached. Retries that reuse a call do not consume a new slot.

## Resumes

- `POST /api/candidates/{id}/resume` takes multipart form data with one PDF in field `file`, up to the `resumeMaxBytes` limit from Settings. Returns 200 `{filename, summary, updatedAt}` and replaces the previous resume on success.
- `DELETE /api/candidates/{id}/resume` returns 200 `{resume: null}`, including if the existing profile has no resume.
- `GET /api/candidates/{id}` and `PATCH /api/candidates/{id}` include `resume`, either the same three fields as upload or null. The API serves neither stored extracted text nor the PDF.

Errors include 400 `invalid_resume_upload`, 413 `resume_too_large` with the effective limit in the message, 422 `invalid_pdf` or `no_extractable_text`, 503 `resume_unconfigured`, and 502 `resume_failed`. An unknown ID returns 404 `not_found`.

Vercel's default request limit is 4.5 MB including multipart overhead. See the [deployment requirements for the full 5 MiB limit](../README.md#resumes-and-interview-questions).

## Judge reruns

`POST /api/calls/{id}/judge` retains dashboard authentication and a one-minute per-call cooldown. A cooldown returns HTTP 429 with `{"error":{"code":"judge_cooldown","message":"Wait before judging this call again.","retry_after_seconds":30}}` and the matching `Retry-After` header. The delay is the remaining wait in whole seconds, rounded up.
