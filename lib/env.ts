import { resumeMaxBytes, type FeatureFlags } from "./contract";

export function effectiveResumeMaxBytes(env: NodeJS.ProcessEnv = process.env) {
  const configured = env.RESUME_MAX_BYTES?.trim();
  if (!configured || !/^\d+$/.test(configured) || Number(configured) === 0) return resumeMaxBytes;
  return Math.min(Number(configured), 5 * 1024 * 1024);
}

/** Opt-in only: opens the dashboard and its APIs to anyone, and forces live calls off. */
export function dashboardAuthDisabled(env: NodeJS.ProcessEnv = process.env) {
  return env.DASHBOARD_AUTH_DISABLED === "true";
}

export function featureFlags(env: NodeJS.ProcessEnv = process.env): FeatureFlags {
  const demo = env.DEMO_MODE === "true" || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY;
  return {
    judge: env.JUDGE_ENABLED === "true",
    enrichment: !demo && !!env.MONID_API_KEY?.trim() && env.ENRICHMENT_ENABLED === "true",
    liveCalls: !demo && !dashboardAuthDisabled(env) && env.ALLOW_LIVE_CALLS === "true",
    demo,
  };
}
