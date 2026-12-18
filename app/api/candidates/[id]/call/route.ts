import { callRequestSchema, e164Schema, outboundIdempotencyKeySchema, type CallResponse } from "@/lib/contract";
import { callKaroConfig, CallKaroError, startOutboundCall } from "@/lib/callkaro";
import { featureFlags } from "@/lib/env";
import { handle, HttpError, json, readJson, requireId } from "@/lib/http";
import { repository } from "@/lib/repository";

export function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { mode, confirm } = callRequestSchema.parse(await readJson(request));
    const flags = featureFlags();
    if (mode === "live" && (!flags.liveCalls || confirm !== true)) {
      throw new HttpError(403, "live_call_forbidden", "Live calls require configuration and explicit confirmation.");
    }
    const id = requireId((await context.params).id);
    const repo = repository();
    const candidate = await repo.getCandidate(id);
    if (!candidate) throw new HttpError(404, "not_found", "Candidate not found.");

    const destination = e164Schema.safeParse(mode === "test" ? process.env.TEST_PHONE_NUMBER : candidate.phone);
    const config = flags.demo ? null : callKaroConfig();
    if ((config || process.env.TEST_PHONE_NUMBER) && !destination.success) {
      throw new HttpError(503, "invalid_destination", "Configure a valid E.164 destination for this call mode.");
    }
    const key = outboundIdempotencyKeySchema.nullable().parse(request.headers.get("Idempotency-Key"));
    const reservation = await repo.beginOutboundCall(id, mode, key, {
      expectedPhone: candidate.phone,
      testNumber: mode === "test" && destination.success ? destination.data : null,
    });
    if (reservation.kind === "candidate_phone_changed") {
      throw new HttpError(409, "candidate_phone_changed", "The applicant phone changed. Refresh and confirm the call again.");
    }
    if (reservation.kind === "test_destination_conflict") {
      throw new HttpError(403, "test_destination_conflict", "The test destination must be separate from the applicant number.");
    }
    if (reservation.kind === "rate_limited") {
      throw new HttpError(429, "call_rate_limited", "Call rate limit reached. Retry next minute.");
    }

    const { callId } = reservation;
    if (reservation.kind === "reused") {
      return json<CallResponse>({ callId, status: reservation.status }, reservation.status === "pending" ? 202 : 200);
    }

    if (!config || !destination.success) {
      const status = await repo.settleOutboundCall(callId, `demo-${callId}`, "queued");
      return json<CallResponse>({ callId, status });
    }
    const { name, college, graduation_year, city } = candidate;
    const metadata: Record<string, string | number> = { candidate_id: id, app_call_id: callId };
    for (const [key, value] of Object.entries({ name, college, graduation_year, city })) {
      if (typeof value === "number") metadata[key] = value;
      else if (value?.trim() && value.trim().toLowerCase() !== "null") metadata[key] = value.trim();
    }
    let sid: string;
    try {
      sid = await startOutboundCall(config, { to_number: destination.data, metadata });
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
