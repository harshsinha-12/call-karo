"use client";
import { useEffect, useRef, useState } from "react";
import { candidateInputSchema, type Candidate } from "@/lib/contract";
import { api, ApiError } from "@/lib/ui/api";
import { buildPatch } from "@/lib/ui/batch";
import { onlyWhileMounted } from "@/lib/ui/guard";
import { resumeErrorMessage } from "@/lib/ui/resume";
import { PrivacyLine, ResumeDropzone, StagedResume } from "@/components/resume/resume-parts";
import { useData } from "@/components/data-provider";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";

export function AddApplicantDialog({ open, onClose, candidate }: { open: boolean; onClose: () => void; candidate?: Candidate | null }) {
  const editing = !!candidate;
  // No dismissal while saving or parsing a resume, so a late completion can never close a newer draft.
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onClose={onClose} dismissible={!busy} title={editing ? "Edit applicant" : "Add applicant"}
      description={editing ? "Fix details before the next call. The agent uses what is on file." : "Only the phone number is required. The agent asks for anything missing."}>
      <Form onClose={onClose} candidate={candidate ?? null} onBusy={setBusy} />
    </Dialog>
  );
}

const FIELDS = [
  { key: "name", label: "Name", placeholder: "Full name" },
  { key: "phone", label: "Phone", placeholder: "+911234567890", required: true, hint: "E.164 format, with country code" },
  { key: "college", label: "College", placeholder: "College or university" },
  { key: "graduation_year", label: "Graduation year", placeholder: "2026", inputMode: "numeric" as const },
  { key: "city", label: "City", placeholder: "City" },
  { key: "github_url", label: "GitHub", placeholder: "https://github.com/username" },
  { key: "linkedin_url", label: "LinkedIn", placeholder: "https://linkedin.com/in/username" },
] as const;

function initial(c: Candidate | null): Record<string, string> {
  if (!c) return {};
  return Object.fromEntries(FIELDS.map(({ key }) => [key, c[key] == null ? "" : String(c[key])]));
}

function Form({ onClose, candidate, onBusy }: { onClose: () => void; candidate: Candidate | null; onBusy: (v: boolean) => void }) {
  const { refresh } = useData();
  const toast = useToast();
  const [values, setValues] = useState<Record<string, string>>(() => initial(candidate));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [resume, setResume] = useState<File | null>(null);
  const [parsing, setParsing] = useState(false);
  // Only the form instance that started a save may close the dialog when it finishes.
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { onBusy(busy); return () => onBusy(false); }, [busy, onBusy]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const closeIfCurrent = onlyWhileMounted(() => mounted.current, onClose);
    const raw = Object.fromEntries(FIELDS.map(({ key }) => [key, values[key]?.trim() || undefined]));
    const parsed = candidateInputSchema.safeParse({
      ...raw, graduation_year: raw.graduation_year ? Number(raw.graduation_year) : undefined,
    });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[String(issue.path[0])] ??= issue.message;
      setErrors(next);
      return;
    }
    setErrors({});
    setBusy(true);
    setFormError(null);
    try {
      let saved;
      if (candidate) {
        const patch = buildPatch(candidate, values, parsed.data);
        if (!Object.keys(patch).length) { closeIfCurrent(); return; }
        saved = await api.updateCandidate(candidate.id, patch);
      } else {
        saved = await api.createCandidate(parsed.data);
        if (resume) {
          // The applicant exists now. If the resume fails, keep the applicant and say so, instead of creating a duplicate on retry.
          setParsing(true);
          try { await api.uploadResume(saved.id, resume); }
          catch (err) {
            await refresh();
            toast("error", `${saved.name ?? "Applicant"} added, but the resume failed: ${err instanceof ApiError ? resumeErrorMessage(err.code, err.message) : "upload failed."} Add it from the report page.`);
            closeIfCurrent();
            return;
          } finally { setParsing(false); }
        }
      }
      await refresh();
      toast("success", `${saved.name ?? "Applicant"} ${candidate ? "updated" : "added"}.`);
      closeIfCurrent();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not save the applicant.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="grid grid-cols-2 gap-x-3 gap-y-3.5">
        {FIELDS.map((f) => {
          const wide = f.key === "name" || f.key === "phone" || f.key === "github_url" || f.key === "linkedin_url";
          const err = errors[f.key];
          return (
            <div key={f.key} className={wide ? "col-span-2" : ""}>
              <label htmlFor={`f-${f.key}`} className="t-small-m mb-1 block text-ink-2">
                {f.label}{"required" in f && f.required && <span className="text-accent"> *</span>}
              </label>
              <input id={`f-${f.key}`} value={values[f.key] ?? ""} placeholder={f.placeholder} inputMode={"inputMode" in f ? f.inputMode : undefined}
                autoFocus={f.key === "name"} aria-invalid={!!err} aria-describedby={err ? `e-${f.key}` : undefined}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                className={`t-body h-10 w-full rounded-lg border bg-surface px-3 placeholder:text-ink-3 focus:border-ink focus:outline-none ${err ? "border-bad" : "border-line-strong"}`} />
              {err ? <p id={`e-${f.key}`} className="t-small mt-1 text-bad">{err}</p>
                : "hint" in f && f.hint ? <p className="t-small mt-1 text-ink-3">{f.hint}</p> : null}
            </div>
          );
        })}
      </div>
      {!candidate && (
        <div className="mt-3.5">
          {resume ? (
            <>
              <div className="t-small-m mb-1 text-ink-2">Resume (PDF, optional)</div>
              <StagedResume file={resume} onRemove={() => setResume(null)} disabled={busy} />
              {parsing && <p role="status" className="t-small mt-1.5 text-ink-3">Reading and summarising the resume. This can take a few seconds.</p>}
            </>
          ) : <ResumeDropzone compact onFile={setResume} />}
          <PrivacyLine />
        </div>
      )}
      {formError && <p role="alert" className="t-small mt-3 text-bad">{formError}</p>}
      <div className="mt-5 flex justify-end gap-2">
        {!busy && <Button variant="ghost" onClick={onClose}>Cancel</Button>}
        <Button type="submit" variant="primary" loading={busy}>{candidate ? "Save changes" : "Add applicant"}</Button>
      </div>
    </form>
  );
}
