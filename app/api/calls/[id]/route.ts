import { handle, HttpError, json, requireId } from "@/lib/http";
import { repository } from "@/lib/repository";

export function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const call = await repository().getCall(requireId((await context.params).id));
    if (!call) throw new HttpError(404, "not_found", "Call not found.");
    return json(call);
  });
}
