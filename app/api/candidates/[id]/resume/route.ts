import { resumeUploadField, type DeleteResumeResponse, type UploadResumeResponse } from "@/lib/contract";
import { effectiveResumeMaxBytes } from "@/lib/env";
import { handle, HttpError, json, requireId } from "@/lib/http";
import { repository } from "@/lib/repository";
import { extractResumeText, resumeModelConfig, summarizeResume } from "@/lib/resume";
import { plainResumeLine } from "@/lib/resume-metadata";

export const runtime = "nodejs";
export const maxDuration = 45;

const invalidUpload = () => new HttpError(400, "invalid_resume_upload", "Send one PDF in the multipart file field.");

async function readPdf(request: Request) {
  const maxFileBytes = effectiveResumeMaxBytes();
  // Bound multipart overhead as well as the file itself, including chunked requests.
  const maxBodyBytes = maxFileBytes + 16 * 1024;
  const tooLarge = () => new HttpError(413, "resume_too_large",
    `The PDF must be ${maxFileBytes.toLocaleString("en-US")} bytes or smaller.`);
  const type = request.headers.get("content-type");
  if (!type?.toLowerCase().startsWith("multipart/form-data;") || !request.body) throw invalidUpload();
  if (Number(request.headers.get("content-length")) > maxBodyBytes) throw tooLarge();

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBodyBytes) {
        await reader.cancel().catch(() => {});
        throw tooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const input = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    input.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const form = await new Response(input, { headers: { "content-type": type } }).formData().catch(() => {
    throw invalidUpload();
  });
  const entries = [...form.entries()];
  const [field, file] = entries[0] ?? [];
  if (entries.length !== 1 || field !== resumeUploadField || !(file instanceof File)) throw invalidUpload();
  if (file.size > maxFileBytes) throw tooLarge();
  if (file.type !== "application/pdf") {
    throw new HttpError(422, "invalid_pdf", "Upload a valid PDF file.");
  }
  return file;
}

export function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const id = requireId((await context.params).id);
    const repo = repository();
    if (!await repo.getCandidate(id)) throw new HttpError(404, "not_found", "Candidate not found.");

    const file = await readPdf(request);
    const extractedText = await extractResumeText(new Uint8Array(await file.arrayBuffer()));
    const summary = await summarizeResume(extractedText, resumeModelConfig());
    const resume: UploadResumeResponse = {
      filename: plainResumeLine(file.name).slice(0, 255).toWellFormed() || "resume.pdf",
      summary,
      updatedAt: new Date().toISOString(),
    };
    await repo.saveResume(id, { ...resume, extractedText, byteSize: file.size });
    return json(resume);
  });
}

export function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const id = requireId((await context.params).id);
    const repo = repository();
    if (!await repo.getCandidate(id)) throw new HttpError(404, "not_found", "Candidate not found.");
    await repo.deleteResume(id);
    return json<DeleteResumeResponse>({ resume: null });
  });
}
