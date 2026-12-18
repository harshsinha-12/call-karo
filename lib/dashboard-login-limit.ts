import "server-only";
import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { SupabaseRepository } from "./supabase-repository";

const local = { window: -1, counts: new Map<string, number>() };

export async function allowDashboardLogin(request: Request, password: string, consume: boolean) {
  const header = process.env.VERCEL === "1"
    ? "X-Vercel-Forwarded-For" : process.env.DASHBOARD_TRUSTED_CLIENT_IP_HEADER?.trim();
  const forwarded = header && /^[a-z][a-z0-9-]{0,63}$/i.test(header) ? request.headers.get(header)?.trim() : null;
  const client = forwarded && isIP(forwarded) ? forwarded : "standalone";
  const key = createHmac("sha256", password).update(`hire-right-login:${client}`).digest("hex");
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: serviceKey } = process.env;
  if (url && serviceKey) return new SupabaseRepository(url, serviceKey).allowDashboardLogin(key, consume);

  const window = Math.floor(Date.now() / 300000);
  if (window !== local.window) {
    local.window = window;
    local.counts.clear();
  }
  const count = local.counts.get(key) ?? 0;
  if (count >= 5) return false;
  if (consume) local.counts.set(key, count + 1);
  return true;
}
