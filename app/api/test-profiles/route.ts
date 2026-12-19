import { testProfileRequestSchema, type TestProfileResponse } from "@/lib/contract";
import { featureFlags } from "@/lib/env";
import { handle, json, readJson } from "@/lib/http";
import { repository } from "@/lib/repository";
import { testDestination } from "@/lib/test-calls";

export function POST(request: Request) {
  return handle(async () => {
    const { phone, name } = testProfileRequestSchema.parse(await readJson(request));
    const destination = testDestination(phone, featureFlags().demo);
    // Demo can simulate a dial without a destination. Its profiles are held in memory.
    const candidate = await repository().createCandidate({ phone: destination ?? "+12025550199", name }, true);
    return json<TestProfileResponse>({ candidateId: candidate.id }, 201);
  });
}
