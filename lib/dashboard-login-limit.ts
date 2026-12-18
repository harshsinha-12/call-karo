import "server-only";
import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { SupabaseRepository } from "./supabase-repository";

const local = { window: -1, counts: new Map<string, number>() };
const fallbackLimit = 30;

function trustedClientAddress(request: Request) {
  const trustProxy = process.env.TRUST_PROXY === "true";
  const configured = process.env.DASHBOARD_TRUSTED_CLIENT_IP_HEADER?.trim().toLowerCase();
  const proxyHeader = configured || (trustProxy ? "x-forwarded-for" : null);
  const header = process.env.VERCEL === "1" ? "x-vercel-forwarded-for" : proxyHeader;
  const forwarded = header && /^[a-z][a-z0-9-]{0,63}$/.test(header) && (header !== "x-forwarded-for" || trustProxy)
    ? request.headers.get(header)?.trim() : null;
  if (forwarded && isIP(forwarded)) return forwarded;

  const peer = (request as Request & { socket?: { remoteAddress?: string } }).socket?.remoteAddress;
  return peer && isIP(peer) ? peer : null;
}

export async function allowDashboardLogin(request: Request, password: string, consume: boolean) {
  const client = trustedClientAddress(request);
  const keyFor = (value: string) => createHmac("sha256", password).update(value).digest("hex");
  const key = client
    ? keyFor(`hire-right-login:ip:${client}`)
    : keyFor(`hire-right-login:unknown-ip:${request.headers.get("User-Agent")?.slice(0, 256) ?? ""}`);
  const fallbackKey = client ? null : keyFor("hire-right-login:unknown-ip-total");
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: serviceKey } = process.env;
  if (url && serviceKey) return new SupabaseRepository(url, serviceKey).allowDashboardLogin(key, consume, fallbackKey);

  const window = Math.floor(Date.now() / 300000);
  if (window !== local.window) {
    local.window = window;
    local.counts.clear();
  }
  const count = local.counts.get(key) ?? 0;
  const fallbackCount = fallbackKey ? local.counts.get(fallbackKey) ?? 0 : 0;
  if (count >= 5 || fallbackCount >= fallbackLimit) return false;
  if (consume) {
    local.counts.set(key, count + 1);
    if (fallbackKey) local.counts.set(fallbackKey, fallbackCount + 1);
  }
  return true;
}
