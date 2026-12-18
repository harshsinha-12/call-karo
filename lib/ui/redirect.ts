/** Only same-origin /dashboard paths are allowed as a post-login target. Everything else falls back to /dashboard. */
export function safeNext(raw: string | null | undefined, origin = "http://localhost"): string {
  const fallback = "/dashboard";
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return fallback;
  try {
    const url = new URL(raw, origin);
    if (url.origin !== origin) return fallback;
    if (url.pathname !== "/dashboard" && !url.pathname.startsWith("/dashboard/")) return fallback;
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}
