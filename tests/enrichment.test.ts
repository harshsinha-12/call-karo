import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/candidates/[id]/enrich/route";
import { yearsOfExperience } from "@/lib/monid";
import { MemoryRepository, repository } from "@/lib/repository";
import { demoCandidates } from "@/lib/seed";

vi.mock("@/lib/repository", { spy: true });

const [first, second] = demoCandidates.slice(2, 4).map((candidate, index) => ({
  ...candidate, github_url: `https://github.com/example-applicant-${index + 1}`,
}));

function enrich(id: string) {
  return POST(new Request(`http://localhost/api/candidates/${id}/enrich`, { method: "POST" }), { params: Promise.resolve({ id }) });
}

describe("Monid applicant enrichment", () => {
  const monid = vi.fn<typeof fetch>();
  let repo: MemoryRepository;
  beforeEach(() => {
    monid.mockReset();
    vi.stubGlobal("fetch", monid);
    vi.stubEnv("DEMO_MODE", "false");
    vi.stubEnv("SUPABASE_URL", "https://example.invalid");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture-key");
    vi.stubEnv("MONID_DAILY_CAP", "1");
    vi.stubEnv("MONID_API_KEY", "fixture-key");
    vi.stubEnv("ENRICHMENT_ENABLED", "true");
    repo = new MemoryRepository([first, second], []);
    vi.mocked(repository).mockReturnValue(repo);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("charges a single budget slot, caches, and keeps suggestions unverified", async () => {
    monid.mockResolvedValueOnce(Response.json({
      status: "COMPLETED",
      output: { user: {
        login: "example-applicant-1", type: "User", public_repos: 4, followers: 3,
        location: "Pune", bio: "Writes example code", email: "example@example.invalid",
      } },
    }));
    const response = await enrich(first.id);
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result).toMatchObject({
      candidate_id: first.id, priority_score: 35, suggested: { city: { value: "Pune", verified: false } },
    });
    expect(result.github).not.toHaveProperty("email");
    expect(await (await enrich(first.id)).json()).toEqual(result);
    expect((await enrich(second.id)).status).toBe(429);
    expect(monid).toHaveBeenCalledTimes(1);
    const [url, options] = monid.mock.calls[0];
    expect(url).toBe("https://api.monid.ai/v1/run");
    expect(JSON.parse(String(options?.body))).toEqual({
      provider: "litescrape", endpoint: "/github/user", input: { username: "example-applicant-1" },
    });
  });

  it.each([404, 200])("maps a missing profile to 422 when Monid returns HTTP %s", async (status) => {
    monid.mockResolvedValueOnce(Response.json({
      status: "COMPLETED", providerResponse: { httpStatus: 404 }, output: null,
    }, { status }));
    const response = await enrich(first.id);
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: { code: "profile_not_found" } });
    expect(await repo.getEnrichment(first.id)).toBeNull();
    expect(monid).toHaveBeenCalledTimes(1);
  });

  it.each([
    { type: "User", status: 200 },
    { type: "Organization", status: 422 },
    { type: undefined, status: 422 },
  ])("checks missing Monid account type against GitHub and handles $type", async ({ type, status }) => {
    monid.mockResolvedValueOnce(Response.json({
      status: "COMPLETED", output: { user: { login: "example-applicant-1", public_repos: 20 } },
    }));
    monid.mockResolvedValueOnce(Response.json({ login: "example-applicant-1", type }));
    expect((await enrich(first.id)).status).toBe(status);
    expect(monid.mock.calls[1][0]).toBe("https://api.github.com/users/example-applicant-1");
    const cached = await repo.getEnrichment(first.id);
    if (status === 200) expect(cached?.priority_score).toBe(60);
    else expect(cached).toBeNull();
  });

  it("rejects a known organization before computing or caching a score", async () => {
    monid.mockResolvedValueOnce(Response.json({
      status: "COMPLETED",
      output: { user: { login: "example-applicant-1", type: "Organization", public_repos: 20 } },
    }));
    const response = await enrich(first.id);
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: { code: "personal_profile_required" } });
    expect(await repo.getEnrichment(first.id)).toBeNull();
    expect(monid).toHaveBeenCalledTimes(1);
  });

  it("uses only the applicant LinkedIn profile URL, caches scores, and keeps suggestions unverified", async () => {
    const applicant = {
      ...first, github_url: null, linkedin_url: "https://in.linkedin.com/in/example-applicant?trk=fixture",
      city: null, college: null,
    };
    repo = new MemoryRepository([applicant], []);
    vi.mocked(repository).mockReturnValue(repo);
    monid.mockResolvedValueOnce(Response.json({
      status: "COMPLETED", providerResponse: { httpStatus: 200 },
      output: { data: {
        publicIdentifier: "example-applicant", headline: "Software Engineer", city: "Pune",
        currentPosition: { title: "Backend Engineer" }, positions: [{ startsAt: "2020-01", endsAt: "2023-01" }],
        education: [{ school: "Example College" }], email: "fixture@example.invalid",
      } },
    }));
    const response = await enrich(applicant.id);
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result).toMatchObject({
      github: null, linkedin: { years_experience: 3, current_role: "Backend Engineer", education_present: true },
      priority_score: 84,
      suggested: {
        city: { value: "Pune", source: "linkedin", verified: false },
        college: { value: "Example College", source: "linkedin", verified: false },
      },
    });
    expect(result.linkedin).not.toHaveProperty("email");
    expect((await repo.getCandidate(applicant.id))?.college).toBeNull();
    expect(await (await enrich(applicant.id)).json()).toEqual(result);
    expect(monid).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(monid.mock.calls[0][1]?.body))).toEqual({
      provider: "ploid", endpoint: "/linkedin/profile", input: { url: "https://www.linkedin.com/in/example-applicant" },
    });
  });

  it("charges both profile reads to the shared cap and maps LinkedIn's nested 404", async () => {
    const applicant = { ...first, linkedin_url: "https://www.linkedin.com/in/example-applicant" };
    repo = new MemoryRepository([applicant, second], []);
    vi.mocked(repository).mockReturnValue(repo);
    expect((await enrich(applicant.id)).status).toBe(429);
    expect(monid).not.toHaveBeenCalled();

    vi.stubEnv("MONID_DAILY_CAP", "2");
    monid.mockResolvedValueOnce(Response.json({ status: "COMPLETED", output: { user: { login: "example-applicant-1", type: "User" } } }));
    monid.mockResolvedValueOnce(Response.json({ status: "COMPLETED", providerResponse: { httpStatus: 404 }, output: null }));
    const response = await enrich(applicant.id);
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: { code: "profile_not_found" } });
    expect(await repo.getEnrichment(applicant.id)).toBeNull();
    expect((await enrich(second.id)).status).toBe(429);
    expect(monid).toHaveBeenCalledTimes(2);
  });

  it("counts non-overlapping years from dated positions", () => {
    expect(yearsOfExperience([
      { startsAt: "Jan 2020", endsAt: "Jan 2023" },
      { startsAt: "2022-01", endsAt: "2024-01" },
      { startsAt: "2025-01", current: true },
      { startsAt: "unknown", current: true },
    ], new Date("2026-01-01T00:00:00Z"))).toBe(5);
  });

  it("makes no calls when disabled or the applicant does not exist", async () => {
    expect((await enrich(demoCandidates[0].id)).status).toBe(404);
    vi.stubEnv("ENRICHMENT_ENABLED", "false");
    expect((await enrich(first.id)).status).toBe(404);
    expect(monid).not.toHaveBeenCalled();
  });
});
