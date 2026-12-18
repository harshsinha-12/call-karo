import { parseCallEnded, webhookEnvelopeSchema } from "@/lib/call-ended";
import type { WebhookResponse } from "@/lib/contract";
import { handle, HttpError, json, readJson } from "@/lib/http";
import { repository } from "@/lib/repository";
import { matchesSecret } from "@/lib/secrets";

export function POST(request: Request) {
  return handle(async () => {
    const secret = process.env.CALLKARO_WEBHOOK_SECRET;
    if (!secret) throw new HttpError(503, "webhook_unconfigured", "The webhook secret is not configured.");
    if (!matchesSecret(request.headers.get("X-CallKaro-Webhook-Secret"), secret)) {
      throw new HttpError(401, "unauthorized", "Invalid webhook secret.");
    }

    const { call, match } = parseCallEnded(webhookEnvelopeSchema.parse(await readJson(request)));
    await repository().ingestEndedCall(call, match);
    return json<WebhookResponse>({ received: true });
  });
}
