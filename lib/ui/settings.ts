import type { SettingsResponse } from "@/lib/contract";

/**
 * Optimistic enrichment switch: show the new value at once, replace it with the server's answer, and roll back with a message on failure.
 * `apply` receives each state to render. Resolves to an error message, or null on success.
 */
export async function saveEnrichment(
  current: SettingsResponse, next: boolean,
  patch: (body: { enrichment: boolean }) => Promise<SettingsResponse>,
  apply: (s: SettingsResponse) => void,
): Promise<string | null> {
  apply({ ...current, flags: { ...current.flags, enrichment: next } });
  try {
    apply(await patch({ enrichment: next }));
    return null;
  } catch (e) {
    apply(current);
    return e instanceof Error && e.message ? e.message : "Could not save. The setting was not changed.";
  }
}
