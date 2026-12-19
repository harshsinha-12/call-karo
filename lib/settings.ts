import "server-only";
import { featureFlags } from "./env";
import type { Repository } from "./repository";

export function enrichmentAvailable() {
  return !featureFlags().demo && Boolean(process.env.MONID_API_KEY?.trim());
}

export async function effectiveFlags(repo: Repository) {
  const flags = featureFlags();
  if (!enrichmentAvailable()) return flags;
  return { ...flags, enrichment: (await repo.getEnrichmentSetting()) ?? flags.enrichment };
}
