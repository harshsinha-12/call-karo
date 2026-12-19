import { settingsPatchSchema, type SettingsResponse } from "@/lib/contract";
import { effectiveResumeMaxBytes } from "@/lib/env";
import { handle, HttpError, json, readJson } from "@/lib/http";
import { repository, type Repository } from "@/lib/repository";
import { effectiveFlags, enrichmentAvailable } from "@/lib/settings";

import { maskTestPhone, testCallCountryCodes, testDestination } from "@/lib/test-calls";

async function settings(repo: Repository) {
  let phone: string | null;
  try {
    phone = testDestination(undefined, true);
  } catch (error) {
    if (!(error instanceof HttpError)) throw error;
    phone = null;
  }
  return json<SettingsResponse>({
    flags: await effectiveFlags(repo),
    enrichmentAvailable: enrichmentAvailable(),
    testPhoneMasked: phone ? maskTestPhone(phone) : null,
    testCallCountryCodes: testCallCountryCodes(),
    resumeMaxBytes: effectiveResumeMaxBytes(),
  });
}

export function GET() {
  return handle(() => settings(repository()));
}

export function PATCH(request: Request) {
  return handle(async () => {
    const { enrichment } = settingsPatchSchema.parse(await readJson(request));
    if (!enrichmentAvailable()) {
      throw new HttpError(503, "enrichment_unavailable", "Enrichment requires a Monid API key and persistent storage.");
    }
    const repo = repository();
    await repo.setEnrichmentSetting(enrichment);
    return settings(repo);
  });
}
