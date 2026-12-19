"use client";
import { useState } from "react";
import type { Resume } from "@/lib/contract";
import { api, ApiError } from "@/lib/ui/api";
import { resumeErrorMessage } from "@/lib/ui/resume";
import { Card, CardLabel } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { PrivacyLine, ResumeCard, ResumeDropzone } from "./resume-parts";

/** Resume card for an existing applicant: upload, replace and remove talk to the API directly. */
export function ResumePanel({ candidateId, resume, onChange }: {
  candidateId: string; resume: Resume | null; onChange: (r: Resume | null) => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState<"upload" | "replace" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setBusy(resume ? "replace" : "upload");
    setError(null);
    try { onChange(await api.uploadResume(candidateId, file)); toast("success", "Resume saved."); }
    catch (e) { setError(e instanceof ApiError ? resumeErrorMessage(e.code, e.message) : "Could not upload the resume."); }
    finally { setBusy(null); }
  }
  async function remove() {
    setBusy("remove");
    setError(null);
    try { await api.deleteResume(candidateId); onChange(null); toast("info", "Resume removed."); }
    catch (e) { setError(e instanceof ApiError ? resumeErrorMessage(e.code, e.message) : "Could not remove the resume."); }
    finally { setBusy(null); }
  }

  return (
    <Card className="p-6">
      <CardLabel>{resume ? "Resume on file" : "Resume"}</CardLabel>
      <div className="mt-3">
        {resume ? (
          <ResumeCard resume={resume} onReplace={upload} onRemove={remove} busy={busy === "replace" || busy === "remove" ? busy : null} error={error} />
        ) : (
          <>
            <ResumeDropzone onFile={upload} busy={busy === "upload"} error={error} label="Upload a PDF" />
            <PrivacyLine />
          </>
        )}
      </div>
    </Card>
  );
}
