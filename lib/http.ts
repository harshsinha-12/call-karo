import { z } from "zod";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

export function json<T>(body: T, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function handle(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof HttpError) {
      const { code, message, retryAfterSeconds } = error;
      const response = json({ error: {
        code, message, ...(retryAfterSeconds !== undefined ? { retry_after_seconds: retryAfterSeconds } : {}),
      } }, error.status);
      if (retryAfterSeconds !== undefined) response.headers.set("Retry-After", String(retryAfterSeconds));
      return response;
    }
    if (error instanceof z.ZodError) return json({
      error: { code: "invalid_request", message: error.issues.map((issue) =>
        [issue.path.join("."), issue.message].filter(Boolean).join(": ")).join("; ") },
    }, 400);
    console.error("Unhandled API error", error instanceof Error ? error.name : "unknown");
    return json({ error: { code: "internal_error", message: "Could not complete the request." } }, 500);
  }
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, "invalid_json", "Expected a JSON request body.");
  }
}

export function requireId(id: string) {
  if (!z.uuid().safeParse(id).success) throw new HttpError(404, "not_found", "Resource not found.");
  return id;
}
