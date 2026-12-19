import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, PATCH } from "@/app/api/settings/route";
import { POST as enrich } from "@/app/api/candidates/[id]/enrich/route";
import { MemoryRepository, repository } from "@/lib/repository";
import { demoCandidates } from "@/lib/seed";
import { SupabaseRepository } from "@/lib/supabase-repository";

vi.mock("@/lib/repository", { spy: true });
const patch = (enrichment: boolean) => PATCH(new Request("http://localhost/api/settings", {
  method: "PATCH", body: JSON.stringify({ enrichment }),
}));

beforeEach(() => {
  vi.stubEnv("DEMO_MODE", "false");
  vi.stubEnv("SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture-key");
  vi.stubEnv("MONID_API_KEY", "fixture-key");
  vi.stubEnv("ENRICHMENT_ENABLED", "true");
  vi.stubEnv("TEST_PHONE_NUMBER", "+919876543210");
  vi.stubEnv("TEST_CALL_COUNTRY_CODES", undefined);
  vi.stubEnv("RESUME_MAX_BYTES", undefined);
  vi.mocked(repository).mockReturnValue(new MemoryRepository());
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("uses the environment default only until the dashboard saves an override", async () => {
  expect(await (await GET()).json()).toMatchObject({
    flags: { enrichment: true }, enrichmentAvailable: true, testPhoneMasked: "•••• 3210",
    testCallCountryCodes: ["+91"], resumeMaxBytes: 4194304,
  });
  expect(await (await patch(false)).json()).toMatchObject({ flags: { enrichment: false } });
  const response = await enrich(new Request("http://localhost"), { params: Promise.resolve({ id: demoCandidates[0].id }) });
  expect(response.status).toBe(404);
  expect(await response.json()).toMatchObject({ error: { code: "enrichment_disabled" } });

  vi.stubEnv("ENRICHMENT_ENABLED", "false");
  expect(await (await patch(true)).json()).toMatchObject({ flags: { enrichment: true } });
  expect(await (await GET()).json()).toMatchObject({ flags: { enrichment: true } });
});

it("returns the saved enrichment setting after PostgREST accepts an empty-body upsert", async () => {
  const supabase = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 201 }))
    .mockResolvedValueOnce(Response.json([{ value: false }]));
  vi.stubGlobal("fetch", supabase);
  vi.mocked(repository).mockReturnValue(new SupabaseRepository("https://example.invalid", "fixture-key"));

  const response = await patch(false);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ flags: { enrichment: false } });
  expect(supabase.mock.calls[0][1]?.method).toBe("POST");
  expect(new Headers(supabase.mock.calls[0][1]?.headers).get("Prefer")).toContain("return=minimal");
  expect(supabase).toHaveBeenCalledTimes(2);
});

it.each([
  ["1048576", 1048576],
  ["5242880", 5242880],
  ["9000000", 5242880],
  ["0", 4194304],
  ["invalid", 4194304],
])("exposes the effective resume limit for RESUME_MAX_BYTES=%s", async (configured, effective) => {
  vi.stubEnv("RESUME_MAX_BYTES", configured);
  expect(await (await GET()).json()).toMatchObject({ resumeMaxBytes: effective });
  expect(await (await patch(true)).json()).toMatchObject({ resumeMaxBytes: effective });
});

it("keeps the saved preference while disabling enrichment without a Monid key or in demo", async () => {
  await patch(true);
  vi.stubEnv("MONID_API_KEY", " ");
  expect(await (await GET()).json()).toMatchObject({ flags: { enrichment: false }, enrichmentAvailable: false });
  expect(await (await patch(false)).json()).toMatchObject({ error: { code: "enrichment_unavailable" } });
  vi.stubEnv("MONID_API_KEY", "fixture-key");
  vi.stubEnv("DEMO_MODE", "true");
  expect(await (await GET()).json()).toMatchObject({ flags: { enrichment: false, demo: true }, enrichmentAvailable: false });
  expect((await patch(false)).status).toBe(503);
  vi.stubEnv("DEMO_MODE", "false");
  expect(await (await GET()).json()).toMatchObject({ flags: { enrichment: true } });
});
