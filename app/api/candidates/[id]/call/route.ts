import { callRequestSchema, outboundIdempotencyKeySchema, type CallResponse } from "@/lib/contract";
import { callKaroConfig, CallKaroError, startOutboundCall } from "@/lib/callkaro";
import { dashboardAuthDisabled, featureFlags } from "@/lib/env";
import { handle, HttpError, json, readJson, requireId } from "@/lib/http";
import { resumeMetadata } from "@/lib/resume-metadata";
import { repository } from "@/lib/repository";
import { testCallDailyCap, testDestination } from "@/lib/test-calls";

export function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { mode, confirm, phone, name: testerName, consent } = callRequestSchema.parse(await readJson(request));
    const flags = featureFlags();
    if (mode === "live" && (!flags.liveCalls || confirm !== true)) {
      throw new HttpError(403, "live_call_forbidden", "Live calls require configuration and explicit confirmation.");
    }
    if (mode === "test" && consent !== true) {
      throw new HttpError(400, "test_consent_required", "Confirm that this is your phone and you consent to receive the test call.");
    }
    const id = requireId((await context.params).id);
    const repo = repository();
    const candidate = await repo.getCandidate(id);
    if (!candidate) throw new HttpError(404, "not_found", "Candidate not found.");

    if (mode === "live" && candidate.self_test) {
      throw new HttpError(403, "test_profile_only", "This profile is available for test calls only.");
    }
    const destination = mode === "test" ? testDestination(phone, flags.demo) : candidate.phone;
    // With no passcode anyone can type a number, so never ring one saved on an applicant.
    if (mode === "test" && destination && dashboardAuthDisabled()
      && (await repo.listCandidates()).some((saved) => !saved.self_test && saved.phone === destination)) {
      throw new HttpError(403, "applicant_number_forbidden", "Open access cannot call a saved applicant number.");
    }
    const config = flags.demo ? null : callKaroConfig();
    const key = outboundIdempotencyKeySchema.nullable().parse(request.headers.get("Idempotency-Key"));
    const resume = config && (mode === "live" || candidate.self_test) ? await repo.getResume(id) : null;
    const reservation = await repo.beginOutboundCall(id, mode, key, {
      expectedPhone: candidate.phone,
      testNumber: mode === "test" ? destination : null,
      ...(mode === "test" ? { consent: true as const, testDailyCap: testCallDailyCap() } : {}),
    });
    if (reservation.kind === "candidate_phone_changed") {
      throw new HttpError(409, "phone_changed", "The applicant phone changed. Refresh and confirm the call again.");
    }
    if (reservation.kind === "test_destination_conflict") {
      throw new HttpError(403, "test_destination_conflict", "The database has not been updated to allow test calls to applicant numbers.");
    }
    if (reservation.kind === "rate_limited") {
      throw new HttpError(429, "call_rate_limited", "Call rate limit reached. Retry next minute.");
    }

    if (reservation.kind === "test_destination_changed") {
      throw new HttpError(409, "test_destination_changed", "Create a new test profile for this destination.");
    }
    if (reservation.kind === "test_daily_limit") {
      throw new HttpError(429, "test_daily_limit", "The daily test call limit has been reached.");
    }

    const { callId } = reservation;
    if (reservation.kind === "reused") {
      return json<CallResponse>({ callId, status: reservation.status }, reservation.status === "pending" ? 202 : 200);
    }

    if (!config || !destination) {
      const status = await repo.settleOutboundCall(callId, `demo-${callId}`, "queued");
      return json<CallResponse>({ callId, status });
    }
    const { name, college, graduation_year, city } = candidate;
    const details = mode === "live"
      ? { name, college, graduation_year, city }
      : { name: testerName ?? (candidate.self_test ? name : null) };
    const metadata: Record<string, string | number> = {
      candidate_id: id, app_call_id: callId, ...resumeMetadata(resume?.summary),
    };
    for (const [key, value] of Object.entries(details)) {
      if (typeof value === "number") metadata[key] = value;
      else if (value?.trim() && value.trim().toLowerCase() !== "null") metadata[key] = value.trim();
    }
    let sid: string;
    try {
      sid = await startOutboundCall(config, { to_number: destination, metadata });
    } catch (error) {
      if (error instanceof CallKaroError && error.rejected) await repo.settleOutboundCall(callId, null, "failed");
      throw error;
    }
    try {
      const status = await repo.settleOutboundCall(callId, sid, "queued");
      return json<CallResponse>({ callId, status });
    } catch {
      // CallKaro accepted the dial. The webhook can reconcile the existing row via app_call_id.
      console.error("Could not link accepted outbound call", callId);
      return json<CallResponse>({ callId, status: "pending" }, 202);
    }
  });
}
