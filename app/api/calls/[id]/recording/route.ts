import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { dashboardAccessError } from "@/lib/dashboard-auth";
import { handle, HttpError, requireId } from "@/lib/http";
import { recordingDisposition, recordingExtension, recordingSource, recordingType } from "@/lib/recording";
import { repository } from "@/lib/repository";

export const maxDuration = 60;

/** Streamed responses are exempt from Vercel's body limit. Anything this large goes straight to the source. */
const MAX_PROXY_BYTES = 100 * 1024 * 1024;
const DEMO_RECORDING = "/demo/placeholder.wav";

const unavailable = () => new HttpError(502, "recording_unavailable", "Could not fetch the recording. Try again shortly.");

export function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const denied = await dashboardAccessError(request);
    if (denied) return denied;
    const repo = repository();
    const call = await repo.getCall(requireId((await context.params).id));
    if (!call) throw new HttpError(404, "not_found", "Call not found.");
    if (!call.recordingUrl) throw new HttpError(404, "no_recording", "No recording for this call yet.");
    const name = call.candidate_id ? (await repo.getCandidate(call.candidate_id))?.name ?? null : null;
    const headers = (extension: string) => new Headers({
      "Content-Type": recordingType(extension),
      "Content-Disposition": recordingDisposition(call, name, extension),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });

    // The seeded demo tone lives in this app's public folder.
    if (call.recordingUrl === DEMO_RECORDING) {
      return new Response(await readFile(join(process.cwd(), "public", "demo", "placeholder.wav")), { headers: headers("wav") });
    }

    const source = recordingSource(call.recordingUrl);
    if (!source) throw new HttpError(422, "recording_host_unsupported", "This recording is not from a supported host.");

    // The timeout covers the wait for headers only, so a slow download is not cut off by it.
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 10_000);
    let upstream: Response;
    try {
      upstream = await fetch(source, {
        redirect: "manual", cache: "no-store", headers: { "Accept-Encoding": "identity" },
        signal: AbortSignal.any([abort.signal, request.signal]),
      });
    } catch {
      throw unavailable();
    } finally {
      clearTimeout(timer);
    }

    const type = upstream.headers.get("Content-Type");
    // Redirects are not followed, and an error page is never saved as audio.
    if (upstream.status !== 200 || !upstream.body || (type && !/^(audio\/|application\/octet-stream)/i.test(type))) {
      await upstream.body?.cancel();
      throw unavailable();
    }
    const length = upstream.headers.get("Content-Length");
    if (Number(length) > MAX_PROXY_BYTES) {
      await upstream.body.cancel();
      return new Response(null, { status: 302, headers: { Location: source.href, "Cache-Control": "no-store" } });
    }
    const response = headers(recordingExtension(source.pathname, type));
    if (length && !upstream.headers.get("Content-Encoding")) response.set("Content-Length", length);
    return new Response(upstream.body, { headers: response });
  });
}
