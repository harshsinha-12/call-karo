import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/candidates/[id]/enrich/route";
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
  beforeEach(() => {
    monid.mockReset();
    vi.stubGlobal("fetch", monid);
    vi.stubEnv("DEMO_MODE", "false");
    vi.stubEnv("SUPABASE_URL", "https://example.invalid");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture-key");
    vi.stubEnv("MONID_DAILY_CAP", "1");
    vi.stubEnv("MONID_API_KEY", "fixture-key");
    vi.stubEnv("ENRICHMENT_ENABLED", "true");
    vi.mocked(repository).mockReturnValue(new MemoryRepository([first, second], []));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("charges a single budget slot, caches, and keeps suggestions unverified", async () => {
    monid.mockResolvedValueOnce(Response.json({
      status: "COMPLETED",
      output: { user: {
        login: "example-applicant-1", public_repos: 4, followers: 3,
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

  it("makes no calls when disabled or the applicant does not exist", async () => {
    expect((await enrich(demoCandidates[0].id)).status).toBe(404);
    vi.stubEnv("ENRICHMENT_ENABLED", "false");
    expect((await enrich(first.id)).status).toBe(404);
    expect(monid).not.toHaveBeenCalled();
  });
});
