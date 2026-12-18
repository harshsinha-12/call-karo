import { callListQuerySchema, type CallsResponse } from "@/lib/contract";
import { handle, json } from "@/lib/http";
import { repository } from "@/lib/repository";

export function GET(request: Request) {
  return handle(async () => {
    const { mode } = callListQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    const calls = await repository().listCalls(mode);
    return json<CallsResponse>(calls.sort((a, b) =>
      Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id)));
  });
}
