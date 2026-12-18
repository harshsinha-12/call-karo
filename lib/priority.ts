import type { Enrichment } from "./contract";

export function computePriority(
  profile: Pick<NonNullable<Enrichment["github"]>, "public_repos" | "followers" | "has_bio">,
  hasLocation: boolean,
): { score: number; reasons: string[] } {
  const repos = Math.min(20, Math.max(0, Math.trunc(profile.public_repos ?? 0)));
  const followers = Math.min(20, Math.max(0, Math.trunc(profile.followers ?? 0)));
  const inputs = [
    { points: repos * 3, reason: `Public repositories: +${repos * 3} points (cap 60)` },
    { points: followers, reason: `Public followers: +${followers} points (cap 20)` },
    { points: profile.has_bio ? 10 : 0, reason: "Public profile bio: +10 points" },
    { points: hasLocation ? 10 : 0, reason: "Public profile location present: +10 points" },
  ];
  const score = inputs.reduce((sum, item) => sum + item.points, 0);
  return {
    score, reasons: score > 0 ? inputs.filter((item) => item.points > 0).map((item) => item.reason)
      : ["No public profile signals available"],
  };
}
