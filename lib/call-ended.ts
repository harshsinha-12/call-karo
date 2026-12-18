import { z } from "zod";
import { callSidSchema } from "./callkaro";
import type { Call } from "./contract";
import { asRecord, mapPostCall, nonempty, numeric } from "./post-call";

export const webhookEnvelopeSchema = z.object({
  event: z.literal("call_ended"),
  data: z.object({ callSid: callSidSchema }).catchall(z.json()),
});

type WebhookEnvelope = z.infer<typeof webhookEnvelopeSchema>;

export type EndedCall = Pick<Call, "callkaro_call_sid" | "transcript" | "recordingUrl" |
  "call_duration" | "hangup_reason" | "post_call" | "raw_post_call"> & {
  callkaro_call_sid: string;
  raw_webhook: WebhookEnvelope;
};
export type WebhookMatch = { callId: string | null; candidateId: string | null };
export const ingestionSchema = z.object({ id: z.uuid(), firstDelivery: z.boolean() });

function metadataId(value: unknown) {
  const result = z.uuid().safeParse(value);
  return result.success ? result.data.toLowerCase() : null;
}

export function parseCallEnded(payload: WebhookEnvelope): { call: EndedCall; match: WebhookMatch } {
  const { data } = payload;
  const metadata = asRecord(data.call_metadata);
  const duration = numeric(data.call_duration);
  const hangup = nonempty(data.hangup_reason);
  const recording = z.url({ protocol: /^https?$/ }).safeParse(nonempty(data.recordingUrl));
  const raw = data.post_call ?? null;
  return {
    call: {
      callkaro_call_sid: data.callSid,
      transcript: nonempty(data.transcription),
      recordingUrl: recording.success ? recording.data : null,
      call_duration: duration !== null && duration >= 0 ? duration : null,
      hangup_reason: hangup,
      post_call: mapPostCall(raw, data.post_call_detail, hangup),
      raw_post_call: raw,
      raw_webhook: payload,
    },
    match: { callId: metadataId(metadata.app_call_id), candidateId: metadataId(metadata.candidate_id) },
  };
}
