import type { Enrichment } from "./contract";
import { plural } from "./ui/format";

type Priority = { score: number; reasons: string[] };

export function computePriority(
  profile: Pick<NonNullable<Enrichment["github"]>, "public_repos" | "followers" | "has_bio">,
  hasLocation: boolean,
): Priority {
  const repos = Math.min(20, Math.max(0, Math.trunc(profile.public_repos ?? 0)));
  const followers = Math.min(20, Math.max(0, Math.trunc(profile.followers ?? 0)));
  const inputs = [
    { points: repos * 3, reason: `Public repositories: +${repos * 3} points (cap 60)` },
    { points: followers, reason: `Public followers: +${plural(followers, "point")} (cap 20)` },
    { points: profile.has_bio ? 10 : 0, reason: "Public profile bio: +10 points" },
    { points: hasLocation ? 10 : 0, reason: "Public profile location present: +10 points" },
  ];
  const score = inputs.reduce((sum, item) => sum + item.points, 0);
  return {
    score, reasons: score > 0 ? inputs.filter((item) => item.points > 0).map((item) => item.reason)
      : ["No public profile signals available"],
  };
}

const softwareRole = /\b(?:sde|software (?:development engineer|engineer|developer)|(?:back[ -]?end|front[ -]?end|full[ -]?stack|web|mobile) (?:engineer|developer))\b/i;

export function computeLinkedInPriority(profile: {
  headline: string | null;
  current_role: string | null;
  years_experience: number;
  education_present: boolean;
}): Priority {
  const relevant = [profile.headline, profile.current_role].some((value) => value && softwareRole.test(value));
  const experience = Math.min(40, Math.floor(profile.years_experience) * 8);
  const education = profile.education_present ? 10 : 0;
  const score = (relevant ? 50 : 0) + experience + education;
  const reasons: string[] = [];
  if (relevant) reasons.push("Software role on public profile (+50 points)");
  if (experience) reasons.push(`Dated work history (+${experience} points, cap 40)`);
  if (education) reasons.push("Education listed (+10 points)");
  return { score, reasons: reasons.length ? reasons : ["No LinkedIn priority signals available"] };
}

export function combinePriorities(github: Priority | null, linkedin: Priority | null): Priority {
  if (!github) return linkedin ?? { score: 0, reasons: [] };
  if (!linkedin) return github;
  return {
    score: Math.round((github.score + linkedin.score) / 2),
    reasons: [
      `Average of GitHub (${github.score}) and LinkedIn (${linkedin.score})`,
      ...github.reasons.map((reason) => `GitHub - ${reason}`),
      ...linkedin.reasons.map((reason) => `LinkedIn - ${reason}`),
    ],
  };
}
