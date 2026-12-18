import { featureFlags } from "@/lib/env";
import { handle, HttpError, json, requireId } from "@/lib/http";
import { runJudge } from "@/lib/judge";
import { repository } from "@/lib/repository";

export const maxDuration = 45;

export function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    if (!featureFlags().judge) throw new HttpError(404, "judge_disabled", "Judge is disabled.");
    const repo = repository();
    const call = await repo.getCall(requireId((await context.params).id));
    if (!call) throw new HttpError(404, "not_found", "Call not found.");
    return json(await runJudge(repo, call));
  });
}
