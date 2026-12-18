import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/candidates/route";
import { GET as detail } from "@/app/api/candidates/[id]/route";
import { MemoryRepository, repository } from "@/lib/repository";
import { demoCandidates, demoCalls } from "@/lib/seed";

vi.mock("@/lib/repository", { spy: true });

const [screened, uncalled] = demoCandidates;
const screening = { ...demoCalls[0], mode: "live" as const };

beforeEach(() => {
  vi.stubEnv("DEMO_MODE", "false");
  vi.stubEnv("SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture-key");
  vi.stubEnv("ALLOW_LIVE_CALLS", "true");
});
afterEach(() => vi.unstubAllEnvs());

const list = async (query = "") => (await GET(new Request(`http://localhost/api/candidates${query}`))).json();

it("uses live calls for filters and ranking while surfacing explicitly included test summaries", async () => {
  const repo = new MemoryRepository([screened, uncalled], [screening]);
  vi.mocked(repository).mockReturnValue(repo);
  const test = await repo.createOutboundCall(screened.id, "test");
  const onlyTest = await repo.createOutboundCall(uncalled.id, "test");
  expect(await list("?status=uncalled")).toEqual([
    expect.objectContaining({ id: uncalled.id, latestCall: null, latestLiveCall: null, latestTestCall: null }),
  ]);
  expect(await list("?status=uncalled&includeTest=true")).toEqual([
    expect.objectContaining({
      id: uncalled.id, latestCall: expect.objectContaining({ id: onlyTest.id, mode: "test" }),
      latestLiveCall: null, latestTestCall: expect.objectContaining({ id: onlyTest.id, mode: "test" }),
    }),
  ]);
  expect(await list("?sort=score&includeTest=true")).toEqual([
    expect.objectContaining({
      id: screened.id, latestCall: expect.objectContaining({ id: screening.id, mode: "live" }),
      latestLiveCall: expect.objectContaining({ id: screening.id, mode: "live" }),
      latestTestCall: expect.objectContaining({ id: test.id, mode: "test" }),
    }),
    expect.objectContaining({ id: uncalled.id }),
  ]);
  const response = await detail(new Request(`http://localhost/api/candidates/${screened.id}`), {
    params: Promise.resolve({ id: screened.id }),
  });
  expect((await response.json()).calls).toEqual([
    expect.objectContaining({ id: test.id, mode: "test" }),
    expect.objectContaining({ id: screening.id, mode: "live" }),
  ]);
});

it.each(["DEMO_MODE", "ALLOW_LIVE_CALLS"] as const)("includes test summaries by default when %s disables live calls", async (key) => {
  vi.stubEnv(key, key === "DEMO_MODE" ? "true" : "false");
  const repo = new MemoryRepository([uncalled], []);
  vi.mocked(repository).mockReturnValue(repo);
  const call = await repo.createOutboundCall(uncalled.id, "test");
  expect(await list()).toEqual([
    expect.objectContaining({ latestCall: expect.objectContaining({ id: call.id, mode: "test" }) }),
  ]);
  expect(await list("?includeTest=false")).toEqual([
    expect.objectContaining({ latestCall: null, latestLiveCall: null, latestTestCall: null }),
  ]);
});
