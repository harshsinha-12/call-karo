import { describe, expect, it } from "vitest";
import { combinePriorities, computeLinkedInPriority, computePriority } from "@/lib/priority";

describe("call priority", () => {
  it("caps popularity and repository signals at 100 total", () => {
    expect(computePriority({ public_repos: 400, followers: 90000, has_bio: true }, true)).toEqual({
      score: 100,
      reasons: [
        "Public repositories: +60 points (cap 60)", "Public followers: +20 points (cap 20)",
        "Public profile bio: +10 points", "Public profile location present: +10 points",
      ],
    });
  });

  it("returns zero with an explanation for missing profile signals", () => {
    expect(computePriority({ public_repos: null, followers: null, has_bio: false }, false))
      .toEqual({ score: 0, reasons: ["No public profile signals available"] });
  });

  it("calculates the result solely from the supplied signals", () => {
    const profile = { public_repos: 3, followers: 4, has_bio: true };
    expect(computePriority(profile, false).score).toBe(23);
    expect(computePriority(profile, true).score).toBe(33);
  });
});

it("scores LinkedIn role relevance, work history, and education with caps", () => {
  const linkedin = computeLinkedInPriority({
    headline: "Senior Software Engineer", current_role: null, years_experience: 12, education_present: true,
  });
  expect(linkedin.score).toBe(100);
  const unrelated = computeLinkedInPriority({
    headline: "Sales Director", current_role: "Account Manager", years_experience: 2, education_present: false,
  });
  expect(unrelated.score).toBe(16);
  expect(combinePriorities({ score: 25, reasons: ["repos"] }, linkedin).score).toBe(63);
});
