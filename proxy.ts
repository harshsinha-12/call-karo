import { NextResponse, type NextRequest } from "next/server";
import { featureFlags } from "@/lib/env";
import { matchesSecret } from "@/lib/secrets";

function reject(status: number, code: string, message: string, challenge = false) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (challenge) headers.set("WWW-Authenticate", 'Basic realm="HireRight Screener", charset="UTF-8"');
  return NextResponse.json({ error: { code, message } }, { status, headers });
}

export function proxy(request: NextRequest) {
  const { pathname, origin } = request.nextUrl;
  if (pathname === "/api/webhooks/callkaro" || pathname.startsWith("/_next/static/") || featureFlags().demo) {
    return NextResponse.next();
  }

  const password = process.env.DASHBOARD_PASSWORD;
  if (!password) return reject(503, "dashboard_unconfigured", "Configure the dashboard passcode.");

  const authorization = request.headers.get("Authorization");
  const encoded = /^Basic ([A-Za-z0-9+/]+={0,2})$/i.exec(authorization ?? "")?.[1];
  const credentials = encoded ? Buffer.from(encoded, "base64").toString("utf8") : "";
  const passcode = credentials.startsWith("hr:") ? credentials.slice("hr:".length) : null;
  if (!matchesSecret(passcode, password)) {
    return reject(401, "dashboard_unauthorized", "Enter the dashboard passcode.", true);
  }

  const callerOrigin = request.headers.get("Origin");
  const isWrite = !["GET", "HEAD", "OPTIONS"].includes(request.method);
  if (isWrite && ((callerOrigin && callerOrigin !== origin) || request.headers.get("Sec-Fetch-Site") === "cross-site")) {
    return reject(403, "origin_forbidden", "Write requests must come from the dashboard origin.");
  }
  return NextResponse.next();
}

export const config = { matcher: ["/:path*"] };
