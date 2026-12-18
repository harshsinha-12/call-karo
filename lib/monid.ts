import "server-only";
import { z } from "zod";
import { enrichmentSchema, type CandidateRecord, type Enrichment } from "./contract";
import { HttpError } from "./http";
import { asRecord, nonempty } from "./post-call";
import { computePriority } from "./priority";

export const enrichmentReservationSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("cached"), enrichment: enrichmentSchema }),
  z.object({ status: z.literal("reserved"), leaseId: z.uuid() }),
  z.object({ status: z.literal("in_progress") }),
  z.object({ status: z.literal("cap_reached") }),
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

export async function fetchEnrichment(key: string, username: string, candidate: CandidateRecord): Promise<Enrichment> {
  try {
    const response = await fetch("https://api.monid.ai/v1/run", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ provider: "litescrape", endpoint: "/github/user", input: { username } }),
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12000),
    });
    const run = response.ok ? monidResponse.parse(await response.json()) : null;
    const providerStatus = run?.providerResponse?.httpStatus ?? response.status;
    if (providerStatus === 404) throw new HttpError(422, "profile_not_found", "The linked GitHub profile was not found.");
    if (!run || run.status !== "COMPLETED" || providerStatus >= 400) throw new Error("Non-success provider response");
    const result = asRecord(run.output);
    const user = githubUser.parse(result.user ?? result);
    if (user.login.toLowerCase() !== username) {
      throw new HttpError(422, "profile_mismatch", "The provider did not return the linked applicant profile.");
    }
    const type = nonempty(user.type)?.toLowerCase() ?? await githubAccountType(username);
    if (type !== "user") {
      throw new HttpError(422, "personal_profile_required", "A verified personal GitHub profile is required for enrichment.");
    }

    const location = nonempty(user.location)?.slice(0, 300) ?? null;
    const github = {
      username, public_repos: user.public_repos ?? null, followers: user.followers ?? null,
      updated_at: user.updated_at ?? null, has_bio: Boolean(nonempty(user.bio)),
    };
    const priority = computePriority(github, Boolean(location));
    return {
      candidate_id: candidate.id, enriched_at: new Date().toISOString(), github, linkedin: null,
      suggested: {
        college: null,
        city: !candidate.city && location ? { value: location, source: "github", verified: false } : null,
      },
      priority_score: priority.score, priority_reasons: priority.reasons,
    };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(502, "monid_failed", "Monid could not return a valid GitHub profile.");
  }
}
