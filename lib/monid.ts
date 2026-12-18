import "server-only";
import { z } from "zod";
import { enrichmentSchema, type CandidateRecord, type Enrichment } from "./contract";
import { HttpError } from "./http";
import { asRecord, nonempty } from "./post-call";
import { combinePriorities, computeLinkedInPriority, computePriority } from "./priority";

export const enrichmentReservationSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("cached"), enrichment: enrichmentSchema }),
  z.object({ status: z.literal("reserved"), leaseId: z.uuid() }),
  z.object({ status: z.literal("in_progress") }),
  z.object({ status: z.literal("cap_reached") }),
  z.object({ status: z.literal("profile_changed") }),
]);

export type EnrichmentReservation = z.infer<typeof enrichmentReservationSchema>;

export function monidConfig() {
  const key = process.env.MONID_API_KEY?.trim();
  const cap = z.coerce.number().int().nonnegative().max(2147483647)
    .safeParse(process.env.MONID_DAILY_CAP?.trim() || "50");
  if (!key || !cap.success) throw new HttpError(503, "monid_unconfigured", "Configure the Monid key and daily request cap.");
  return { key, cap: cap.data };
}

export function githubUsername(url: string | null) {
  if (!url) return null;
  try {
    const profile = new URL(url);
    if (profile.origin !== "https://github.com" || profile.username || profile.password) return null;
    const match = /^\/([A-Za-z0-9][A-Za-z0-9-]{0,38})\/?$/.exec(profile.pathname);
    return match?.[1].toLowerCase() ?? null;
  } catch {
    return null;
  }
}

export function linkedinProfileUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    const slug = /^\/in\/([A-Za-z0-9%-]{1,100})\/?$/.exec(url.pathname)?.[1];
    if (!slug || url.protocol !== "https:" || url.port || url.username || url.password
      || !/^(?:[a-z]{2,3}\.)?linkedin\.com$/.test(url.hostname)) return null;
    const decoded = decodeURIComponent(slug);
    if (!/^[\p{L}\p{N}-]+$/u.test(decoded)) return null;
    return `https://www.linkedin.com/in/${encodeURIComponent(decoded.toLowerCase())}`;
  } catch {
    return null;
  }
}

export type EnrichmentSources = {
  github: string | null;
  linkedin: string | null;
  github_url: string | null;
  linkedin_url: string | null;
};

export function enrichmentSources(candidate: CandidateRecord): EnrichmentSources {
  return {
    github: githubUsername(candidate.github_url), linkedin: linkedinProfileUrl(candidate.linkedin_url),
    github_url: candidate.github_url, linkedin_url: candidate.linkedin_url,
  };
}

const monidResponse = z.object({
  status: z.string(),
  output: z.unknown(),
  providerResponse: z.object({ httpStatus: z.number().int() }).nullish(),
});
const githubIdentity = z.object({ login: z.string(), type: z.string().nullish() });
const githubUser = githubIdentity.extend({
  public_repos: z.number().int().nonnegative().nullish(),
  followers: z.number().int().nonnegative().nullish(),
  updated_at: z.string().nullish(),
  bio: z.string().nullish(),
  location: z.string().nullish(),
});

async function githubAccountType(username: string): Promise<string | null> {
  try {
    const response = await fetch(`https://api.github.com/users/${encodeURIComponent(username)}`, {
      headers: { Accept: "application/vnd.github+json" },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(4000),
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error("GitHub verification request failed");
    const account = githubIdentity.safeParse(await response.json());
    if (!account.success || account.data.login.toLowerCase() !== username) return null;
    return nonempty(account.data.type)?.toLowerCase() ?? null;
  } catch {
    throw new HttpError(503, "github_verification_unavailable", "GitHub account verification is temporarily unavailable.");
  }
}

async function runMonid(key: string, source: "GitHub" | "LinkedIn", usernameOrUrl: string) {
  const body = source === "GitHub"
    ? { provider: "litescrape", endpoint: "/github/user", input: { username: usernameOrUrl } }
    : { provider: "ploid", endpoint: "/linkedin/profile", input: { url: usernameOrUrl } };
  const response = await fetch("https://api.monid.ai/v1/run", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12000),
  });
  const run = response.ok ? monidResponse.parse(await response.json()) : null;
  const providerStatus = run?.providerResponse?.httpStatus ?? response.status;
  if (providerStatus === 404) throw new HttpError(422, "profile_not_found", `The linked ${source} profile was not found.`);
  if (!run || run.status !== "COMPLETED" || providerStatus >= 400) throw new Error("Non-success provider response");
  return asRecord(run.output);
}

async function fetchGitHub(key: string, username: string) {
  const result = await runMonid(key, "GitHub", username);
  const user = githubUser.parse(result.user ?? result);
  if (user.login.toLowerCase() !== username) {
    throw new HttpError(422, "profile_mismatch", "The provider did not return the linked GitHub profile.");
  }
  const type = nonempty(user.type)?.toLowerCase() ?? await githubAccountType(username);
  if (type !== "user") {
    throw new HttpError(422, "personal_profile_required", "A verified personal GitHub profile is required for enrichment.");
  }
  const city = nonempty(user.location)?.slice(0, 300) ?? null;
  const profile = {
    username, public_repos: user.public_repos ?? null, followers: user.followers ?? null,
    updated_at: user.updated_at ?? null, has_bio: Boolean(nonempty(user.bio)),
  };
  return { profile, city, priority: computePriority(profile, Boolean(city)) };
}

const positionSchema = z.object({
  title: z.string().nullish(), startsAt: z.string().nullish(), endsAt: z.string().nullish(),
  current: z.boolean().optional(),
});
const linkedinUser = z.object({
  publicIdentifier: z.string().nullish(), profileUrl: z.string().nullish(),
  headline: z.string().nullish(), city: z.string().nullish(), location: z.string().nullish(),
  currentPosition: positionSchema.nullish(), positions: z.array(positionSchema).nullish(),
  education: z.array(z.object({ school: z.string().nullish() })).nullish(),
});

const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
function calendarMonth(value: string | null | undefined): number | null {
  const text = value?.trim();
  const iso = /^(\d{4})(?:-(0[1-9]|1[0-2])(?:-\d{2}(?:T.*)?)?)?$/.exec(text ?? "");
  if (iso) return Number(iso[1]) * 12 + Number(iso[2] ?? "1") - 1;
  const label = /^([a-z]{3,9}) (\d{4})$/i.exec(text ?? "");
  const month = label ? months.indexOf(label[1].slice(0, 3).toLowerCase()) : -1;
  return label && month >= 0 ? Number(label[2]) * 12 + month : null;
}

export function yearsOfExperience(positions: z.infer<typeof positionSchema>[], asOf: Date) {
  const now = asOf.getUTCFullYear() * 12 + asOf.getUTCMonth();
  const intervals: [number, number][] = [];
  for (const position of positions) {
    const start = calendarMonth(position.startsAt);
    const end = position.current ? now : calendarMonth(position.endsAt);
    if (start !== null && end !== null && start < Math.min(end, now)) intervals.push([start, Math.min(end, now)]);
  }
  let total = 0;
  let through = 0;
  for (const [start, end] of intervals.sort((a, b) => a[0] - b[0])) {
    total += Math.max(0, end - Math.max(start, through));
    through = Math.max(through, end);
  }
  return Math.floor(total / 12);
}

async function fetchLinkedIn(key: string, url: string, asOf: Date) {
  const result = await runMonid(key, "LinkedIn", url);
  const user = linkedinUser.parse(result.data ?? result);
  const returnedUrl = user.profileUrl ? linkedinProfileUrl(user.profileUrl) : null;
  const identifierUrl = user.publicIdentifier ? linkedinProfileUrl(`https://www.linkedin.com/in/${encodeURIComponent(user.publicIdentifier)}`) : null;
  if ((returnedUrl ?? identifierUrl) !== url) {
    throw new HttpError(422, "profile_mismatch", "The provider did not return the linked LinkedIn profile.");
  }
  const city = nonempty(user.city ?? user.location)?.slice(0, 300) ?? null;
  const college = (user.education ?? []).map((entry) => nonempty(entry.school)).find(Boolean)?.slice(0, 300) ?? null;
  const positions = [...(user.positions ?? []), ...(user.currentPosition ? [user.currentPosition] : [])];
  const profile = {
    profile_url: url, headline: nonempty(user.headline)?.slice(0, 300) ?? null,
    current_role: nonempty(user.currentPosition?.title ?? positions.find((position) => position.current)?.title)?.slice(0, 300) ?? null,
    years_experience: yearsOfExperience(positions, asOf), education_present: college !== null,
  };
  return { profile, city, college, priority: computeLinkedInPriority(profile) };
}

export async function fetchEnrichment(key: string, sources: EnrichmentSources, candidate: CandidateRecord): Promise<Enrichment> {
  try {
    const now = new Date();
    const [github, linkedin] = await Promise.all([
      sources.github ? fetchGitHub(key, sources.github) : null,
      sources.linkedin ? fetchLinkedIn(key, sources.linkedin, now) : null,
    ]);
    const priority = combinePriorities(github?.priority ?? null, linkedin?.priority ?? null);
    const city = linkedin?.city ?? github?.city;
    return {
      candidate_id: candidate.id, enriched_at: now.toISOString(),
      github: github?.profile ?? null, linkedin: linkedin?.profile ?? null,
      suggested: {
        college: !candidate.college && linkedin?.college
          ? { value: linkedin.college, source: "linkedin", verified: false } : null,
        city: !candidate.city && city ? { value: city, source: linkedin?.city ? "linkedin" : "github", verified: false } : null,
      },
      priority_score: priority.score, priority_reasons: priority.reasons,
    };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(502, "monid_failed", "Monid could not return a valid applicant profile.");
  }
}

export function currentSuggestions(enrichment: Enrichment, candidate: Pick<CandidateRecord, "city" | "college">): Enrichment {
  return {
    ...enrichment,
    suggested: {
      city: candidate.city ? null : enrichment.suggested.city,
      college: candidate.college ? null : enrichment.suggested.college,
    },
  };
}
