export const RESUME_PRIVACY = "Resume text is summarised by OpenAI and a short summary is shared with the voice agent for the call.";

type FileLike = { name: string; size: number; type: string };

/** Client-side check before any upload. Returns a message, or null when the file is acceptable. */
export function validateResumeFile(file: FileLike, maxBytes: number): string | null {
  const isPdf = file.type === "application/pdf" || (file.type === "" && /\.pdf$/i.test(file.name));
  if (!isPdf) return "Only PDF files are supported.";
  if (file.size === 0) return "This file is empty.";
  if (file.size > maxBytes) return `This PDF is over ${formatLimit(maxBytes)}. Upload a smaller file.`;
  return null;
}

const RESUME_ERRORS: Record<string, string> = {
  no_extractable_text: "No text could be read from this PDF. It may be a scan or an image. Upload a text-based PDF.",
  invalid_pdf: "This file could not be read as a PDF. Try exporting it again.",
  invalid_resume_upload: "Upload one PDF file.",
  resume_unconfigured: "Resume parsing is not set up on this deployment.",
  resume_failed: "The resume could not be summarised right now. Try again in a moment.",
  network: "Could not reach the server. Check your connection and try again.",
};

/** Specific copy for known server codes. Anything else falls back to the server's own message. */
export function resumeErrorMessage(code: string, serverMessage?: string): string {
  return RESUME_ERRORS[code] ?? (serverMessage || "Could not process this resume. Try again.");
}

export function formatBytes(n: number): string {
  return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

/** Size limit for display, for example "4 MB". Whole megabytes drop the decimals. */
export function formatLimit(bytes: number): string {
  const mb = bytes / 1024 / 1024;
  return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB`;
}
