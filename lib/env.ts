import type { FeatureFlags } from "./contract";

export function featureFlags(env: NodeJS.ProcessEnv = process.env): FeatureFlags {
  const demo = env.DEMO_MODE === "true" || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY;
  return {
    judge: !demo && env.JUDGE_ENABLED === "true",
    enrichment: !demo && env.ENRICHMENT_ENABLED === "true",
    liveCalls: !demo && env.ALLOW_LIVE_CALLS === "true",
    demo,
  };
}
