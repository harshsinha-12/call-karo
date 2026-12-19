import { z } from "zod";
import {
  callListItemSchema, callResponseSchema, callSchema, candidateDetailSchema, candidateSchema, enrichmentSchema, errorSchema,
  dashboardAuthResponseSchema, judgeSchema, settingsSchema, resumeSchema, resumeUploadField, testProfileResponseSchema,
  type CallRequest, type TestProfileRequest, type SettingsPatchRequest, type CreateCandidateRequest, type UpdateCandidateRequest,
} from "@/lib/contract";

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly retryAfterSeconds?: number) { super(message); }
}

async function request<S extends z.ZodType>(url: string, schema: S, init?: RequestInit): Promise<z.output<S>> {
  let res: Response;
  try {
    // Multipart bodies set their own boundary, so only JSON bodies get a Content-Type.
    const json = !(init?.body instanceof FormData);
    res = await fetch(url, { ...init, cache: "no-store", headers: { ...(json ? { "Content-Type": "application/json" } : {}), ...init?.headers } });
  } catch {
    throw new ApiError(0, "network", "Could not reach the server.");
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const parsed = errorSchema.safeParse(body);
    const protectedCall = !url.startsWith("/api/auth/");
    if (res.status === 401 && protectedCall && typeof window !== "undefined") {
      // Session expired or missing: send the user to sign in instead of showing a broken page.
      const next = window.location.pathname.startsWith("/dashboard") ? window.location.pathname + window.location.search : "/dashboard";
      window.location.assign(new URL(`/login?next=${encodeURIComponent(next)}`, window.location.origin));
    }
    throw new ApiError(res.status, parsed.success ? parsed.data.error.code : "unknown",
      parsed.success ? parsed.data.error.message : `Request failed (${res.status}).`,
      parsed.success ? parsed.data.error.retry_after_seconds : undefined);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ApiError(res.status, "bad_response", "This page is out of date. Reload it and try again.");
  return parsed.data;
}

export const api = {
  login: (passcode: string) => request("/api/auth/login", dashboardAuthResponseSchema, { method: "POST", body: JSON.stringify({ passcode }) }),
  logout: () => request("/api/auth/logout", dashboardAuthResponseSchema, { method: "POST" }),
  settings: () => request("/api/settings", settingsSchema),
  updateSettings: (patch: SettingsPatchRequest) =>
    request("/api/settings", settingsSchema, { method: "PATCH", body: JSON.stringify(patch) }),
  createTestProfile: (body: TestProfileRequest) =>
    request("/api/test-profiles", testProfileResponseSchema, { method: "POST", body: JSON.stringify(body) }),
  uploadResume: (id: string, file: File) => {
    const form = new FormData();
    // Browsers leave File.type empty for some .pdf files, and the server requires application/pdf.
    form.append(resumeUploadField, file.type === "application/pdf" ? file : new File([file], file.name, { type: "application/pdf" }));
    return request(`/api/candidates/${id}/resume`, resumeSchema, { method: "POST", body: form });
  },
  deleteResume: (id: string) =>
    request(`/api/candidates/${id}/resume`, z.object({ resume: z.null() }), { method: "DELETE" }),
  candidates: () => request("/api/candidates?includeTest=true", z.array(candidateSchema)),
  candidate: (id: string) => request(`/api/candidates/${id}`, candidateDetailSchema),
  createCandidate: (input: CreateCandidateRequest) =>
    request("/api/candidates", candidateSchema, { method: "POST", body: JSON.stringify(input) }),
  calls: () => request("/api/calls", z.array(callListItemSchema)),
  updateCandidate: (id: string, patch: UpdateCandidateRequest) =>
    request(`/api/candidates/${id}`, candidateDetailSchema, { method: "PATCH", body: JSON.stringify(patch) }),
  placeCall: (id: string, body: CallRequest, idempotencyKey?: string) =>
    request(`/api/candidates/${id}/call`, callResponseSchema, {
      method: "POST", body: JSON.stringify(body), headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
    }),
  call: (id: string) => request(`/api/calls/${id}`, callSchema),
  enrich: (id: string) => request(`/api/candidates/${id}/enrich`, enrichmentSchema, { method: "POST" }),
  judge: (id: string) => request(`/api/calls/${id}/judge`, judgeSchema, { method: "POST" }),
};
