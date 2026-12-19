import { postCallSchema, type PostCall } from "./contract";
import type { z } from "zod";

export function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value === "string" && value.trim().startsWith("{")) {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}

export function nonempty(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text && !/^(null|undefined)$/i.test(text) ? text : null;
}

export function numeric(value: unknown): number | null {
  if (typeof value === "string" && /^[+-]?\d+(?:\.\d+)?$/.test(value.trim())) value = Number(value);
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

const keyFor = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

function fields(raw: unknown) {
  const root = asRecord(raw);
  const wrappers = [root.variables, root.results, root.values, root.extracted_variables, Array.isArray(raw) ? raw : root];
  const result = new Map<string, unknown>();
  for (const wrapper of wrappers) {
    const entries = Array.isArray(wrapper) ? wrapper : Object.entries(asRecord(wrapper))
      .map(([name, value]) => ({ name, value }));
    for (const entry of entries) {
      const item = asRecord(entry);
      const key = nonempty(item.name ?? item.key ?? item.variable_name);
      const value = item.value ?? item.extracted_value;
      if (key && value != null) result.set(keyFor(key), asRecord(value).value ?? value);
    }
  }
  return result;
}

function boolean(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  const normalized = String(value).trim().toLowerCase();
  if (["true", "yes", "1"].includes(normalized)) return true;
  if (["false", "no", "0"].includes(normalized)) return false;
  return null;
}

function list(value: unknown): string[] | null {
  const items = Array.isArray(value) ? value : nonempty(value)?.split(/\r?\n/) ?? [];
  const strings = items.map((item) => nonempty(asRecord(item).quote ?? asRecord(item).text ?? item))
    .filter((item): item is string => item !== null);
  return strings.length ? strings : null;
}

export function mapPostCall(raw: unknown, detail: unknown, hangup: string | null = null): PostCall {
  const valueMaps = [fields(raw), fields(detail)];
  function read<T>(schema: z.ZodType<T>, normalize: (value: unknown) => unknown, ...keys: string[]): T | null {
    for (const values of valueMaps) {
      for (const key of keys) {
        const parsed = schema.safeParse(normalize(values.get(keyFor(key))));
        if (parsed.success && parsed.data !== null) return parsed.data;
      }
    }
    return null;
  }
  const shape = postCallSchema.shape;
  const slug = (value: unknown) => nonempty(value)?.toLowerCase().replace(/[ -]+/g, "_");
  const fallbackOutcome = hangup === "VOICEMAIL_DETECTED" || hangup === "USER_REJECTED"
    || hangup === "USER_UNAVAILABLE" || hangup === "USER_UNRESPONSIVE" ? "no_response" : null;

  return {
    call_outcome: read(shape.call_outcome, slug, "call_outcome", "outcome") ?? fallbackOutcome,
    interview_completed: read(shape.interview_completed, boolean, "interview_completed", "completed"),
    language_used: read(shape.language_used, slug, "language_used", "language"),
    callback_time: read(shape.callback_time, nonempty, "callback_time", "callback_at"),
    name_confirmed: read(shape.name_confirmed, boolean, "name_confirmed"),
    college: read(shape.college, nonempty, "college", "college_name", "university"),
    graduation_year: read(shape.graduation_year, numeric, "graduation_year", "grad_year", "year_of_graduation"),
    city: read(shape.city, nonempty, "city", "current_city"),
    notice_period: read(shape.notice_period, nonempty, "notice_period"),
    notice_period_days: read(shape.notice_period_days, numeric, "notice_period_days"),
    details_corrected: read(shape.details_corrected,
      (value) => nonempty(value) ?? (typeof value === "boolean" ? String(value) : null), "details_corrected"),
    technical_score: read(shape.technical_score, numeric, "technical_score", "tech_score"),
    communication_score: read(shape.communication_score, numeric, "communication_score", "comms_score"),
    project_ownership: read(shape.project_ownership, slug, "project_ownership"),
    strengths: read(shape.strengths, list, "strengths"),
    gaps: read(shape.gaps, list, "gaps", "weaknesses"),
    evidence: read(shape.evidence, list, "evidence"),
    red_flags: read(shape.red_flags, list, "red_flags"),
    recommendation: read(shape.recommendation, slug, "recommendation", "hire_recommendation"),
    recommendation_reason: read(shape.recommendation_reason, nonempty, "recommendation_reason", "reason"),
    hr_summary: read(shape.hr_summary, nonempty, "hr_summary", "summary"),
  };
}
