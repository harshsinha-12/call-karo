import { callRequestSchema, e164Schema, type CallResponse } from "@/lib/contract";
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
    if (mode === "test" && destination.success && destination.data === candidate.phone) {
      throw new HttpError(403, "test_destination_conflict", "The test destination must be separate from the applicant number.");
    }
    if (!await repo.takeCallRateSlot(id)) {
      throw new HttpError(429, "call_rate_limited", "Call rate limit reached. Retry next minute.");
    }

    const call = await repo.createOutboundCall(id, mode);
    if (!config || !destination.success) {
      const status = await repo.settleOutboundCall(call.id, `demo-${call.id}`, "queued");
      return json<CallResponse>({ callId: call.id, status });
    }
    const { name, college, graduation_year, city } = candidate;
    const metadata: Record<string, string | number> = { candidate_id: id, app_call_id: call.id };
    for (const [key, value] of Object.entries({ name, college, graduation_year, city })) {
      if (typeof value === "number") metadata[key] = value;
      else if (value?.trim() && value.trim().toLowerCase() !== "null") metadata[key] = value.trim();
    }
    let sid: string;
    try {
      sid = await startOutboundCall(config, { to_number: destination.data, metadata });
    } catch (error) {
      if (error instanceof CallKaroError && error.rejected) await repo.settleOutboundCall(call.id, null, "failed");
      throw error;
    }
    try {
      const status = await repo.settleOutboundCall(call.id, sid, "queued");
      return json<CallResponse>({ callId: call.id, status });
    } catch {
      // CallKaro accepted the dial. The webhook can reconcile the existing row via app_call_id.
      console.error("Could not link accepted outbound call", call.id);
      return json<CallResponse>({ callId: call.id, status: "pending" }, 202);
    }
  });
}
