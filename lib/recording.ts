import type { Call } from "./contract";

/** The only host CallKaro serves recordings from. The server never fetches any other. */
const RECORDING_HOSTS = new Set(["callcenterthink.blob.core.windows.net"]);

const AUDIO_TYPES: Record<string, string> = {
  mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", ogg: "audio/ogg", webm: "audio/webm",
};

export function recordingSource(value: string) {
  let url: URL;
  try { url = new URL(value); } catch { return null; }
  const allowed = url.protocol === "https:" && RECORDING_HOSTS.has(url.hostname) && !url.port && !url.username && !url.password;
  return allowed ? url : null;
}

export function recordingExtension(path: string, contentType: string | null) {
  const ext = /\.([a-z0-9]+)$/i.exec(path)?.[1].toLowerCase();
  if (ext && ext in AUDIO_TYPES) return ext;
  const type = contentType?.split(";")[0].trim().toLowerCase();
  return Object.keys(AUDIO_TYPES).find((key) => AUDIO_TYPES[key] === type) ?? "mp3";
}

export const recordingType = (extension: string) => AUDIO_TYPES[extension];

/** Content-Disposition with candidate name, IST date and call mode. Names may be in any script. */
export function recordingDisposition(call: Pick<Call, "created_at" | "mode">, name: string | null, extension: string) {
  const who = (name ?? "").normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  const date = new Date(call.created_at).toLocaleDateString("en-CA", { timeZone: "Asia/Calcutta" });
  const file = `${[who || "unknown", date, call.mode ?? "unclassified"].join("_")}.${extension}`;
  const ascii = file.replace(/[^\x20-\x7e]+/g, "");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file)}`;
}
