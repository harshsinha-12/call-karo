export const RESUME_MAX_BYTES = 5 * 1024 * 1024;
export const RESUME_PRIVACY = "Resume text is summarised by OpenAI and a short summary is shared with the voice agent for the call.";

type FileLike = { name: string; size: number; type: string };

/** Client-side check before any upload. Returns a message, or null when the file is acceptable. */
export function validateResumeFile(file: FileLike): string | null {
  const isPdf = file.type === "application/pdf" || (file.type === "" && /\.pdf$/i.test(file.name));
  if (!isPdf) return "Only PDF files are supported.";
  if (file.size === 0) return "This file is empty.";
  if (file.size > RESUME_MAX_BYTES) return "This PDF is over 5 MB. Upload a smaller file.";
  return null;
}

const RESUME_ERRORS: Record<string, string> = {
  no_extractable_text: "No text could be read from this PDF. It may be a scan or an image. Upload a text-based PDF.",
  resume_unconfigured: "Resume parsing is not set up on this deployment.",
  file_too_large: "This PDF is over 5 MB. Upload a smaller file.",
  payload_too_large: "This PDF is over 5 MB. Upload a smaller file.",
  unsupported_media_type: "Only PDF files are supported.",
  invalid_file: "Only PDF files are supported.",
  rate_limited: "Too many uploads. Try again in a minute.",
  network: "Could not reach the server. Check your connection and try again.",
};

/** Specific copy for known server codes. Anything else falls back to the server's own message. */
export function resumeErrorMessage(code: string, serverMessage?: string): string {
  return RESUME_ERRORS[code] ?? (serverMessage || "Could not process this resume. Try again.");
}

export function formatBytes(n: number): string {
  return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}
