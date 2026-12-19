"use client";
import { useId, useRef, useState } from "react";
import { FileText, Upload } from "lucide-react";
import type { Resume } from "@/lib/contract";
import { RESUME_PRIVACY, formatBytes, formatLimit, validateResumeFile } from "@/lib/ui/resume";
import { useData } from "@/components/data-provider";
import { when } from "@/lib/ui/format";
import { Button, Spinner } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";

/** Click or drag-and-drop PDF picker. Validates on the client, then hands a good file to onFile. */
export function ResumeDropzone({ onFile, busy, error, compact, label = "Resume (PDF, optional)" }: {
  onFile: (file: File) => void; busy?: boolean; error?: string | null; compact?: boolean; label?: string;
}) {
  const id = useId();
  const max = useData().settings?.resumeMaxBytes;
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [local, setLocal] = useState<string | null>(null);
  const shown = local ?? error ?? null;

  function take(file: File | undefined) {
    if (!file || busy) return;
    if (max === undefined) return;
    const problem = validateResumeFile(file, max);
    setLocal(problem);
    if (!problem) onFile(file);
  }

  return (
    <div>
      <div className="t-small-m mb-1 text-ink-2">{label}</div>
      <label htmlFor={id}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); }}
        className={cn("flex cursor-pointer items-center gap-3 rounded-xl border border-dashed px-4 text-ink-2 transition-colors",
          "focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink",
          compact ? "min-h-[56px] py-2.5" : "min-h-[84px] py-4",
          over ? "border-ink bg-sunken" : "border-line-strong bg-surface hover:bg-sunken",
          (busy || max === undefined) && "pointer-events-none opacity-60")}>
        {busy ? <Spinner className="size-4" /> : <Upload className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />}
        <span className="t-small">
          {busy ? "Reading and summarising. This can take a few seconds." : max === undefined ? "Resume upload is not available on this server." : <><span className="t-small-m text-ink">Choose a PDF</span> or drop it here. Up to {formatLimit(max)}.</>}
        </span>
        <input ref={input} id={id} type="file" accept="application/pdf,.pdf" className="sr-only" disabled={busy || max === undefined}
          aria-describedby={shown ? `${id}-err` : undefined}
          onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {shown && <p id={`${id}-err`} role="alert" className="t-small mt-1.5 text-bad">{shown}</p>}
    </div>
  );
}

export function PrivacyLine() {
  return <p className="t-small mt-2 text-ink-3">{RESUME_PRIVACY}</p>;
}

/** A file picked but not yet sent. It is uploaded once the applicant or test profile exists. */
export function StagedResume({ file, onRemove, disabled }: { file: File; onRemove: () => void; disabled?: boolean }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3">
      <FileText className="size-4 shrink-0 text-ink-2" strokeWidth={1.75} aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="t-body-m truncate">{file.name}</div>
        <div className="t-small text-ink-3">{formatBytes(file.size)}. Summarised when you continue.</div>
      </div>
      <Button variant="ghost" className="!px-3 !py-1.5" onClick={onRemove} disabled={disabled} aria-label={`Remove ${file.name}`}>Remove</Button>
    </div>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <div className="t-label mb-1.5 text-ink-3">{title}</div>
      <ul className="space-y-1">{items.map((i) => <li key={i} className="t-small flex gap-2.5 text-ink-2"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-ink-3" />{i}</li>)}</ul>
    </div>
  );
}

/** Only the summary fields the API returns are shown. Raw resume text never reaches the browser. */
export function ResumeCard({ resume, onReplace, onRemove, busy, error }: {
  resume: Resume; onReplace: (file: File) => void; onRemove: () => void; busy?: "replace" | "remove" | null; error?: string | null;
}) {
  const [confirming, setConfirming] = useState(false);
  const max = useData().settings?.resumeMaxBytes;
  const picker = useRef<HTMLInputElement>(null);
  const [local, setLocal] = useState<string | null>(null);
  const s = resume.summary;
  const education = [s.education.college, s.education.year].filter(Boolean).join(", ");
  const shown = local ?? error ?? null;
  return (
    <div aria-busy={!!busy}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <FileText className="mt-0.5 size-4 shrink-0 text-ink-2" strokeWidth={1.75} aria-hidden />
          <div className="min-w-0">
            <div className="t-body-m break-all">{resume.filename}</div>
            <div className="t-small text-ink-3">Uploaded {when(resume.updatedAt)} IST</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {confirming ? (
            <>
              <span className="t-small text-ink-2">Remove this resume?</span>
              <Button variant="ghost" className="!px-3 !py-1.5" onClick={() => setConfirming(false)}>Keep</Button>
              <Button variant="primary" className="!px-3 !py-1.5" loading={busy === "remove"} onClick={() => { onRemove(); }}>Remove</Button>
            </>
          ) : (
            <>
              <Button className="!px-3 !py-1.5" loading={busy === "replace"} disabled={!!busy} onClick={() => picker.current?.click()}>Replace</Button>
              <Button variant="ghost" className="!px-3 !py-1.5" disabled={!!busy} onClick={() => setConfirming(true)}>Remove</Button>
            </>
          )}
          <input ref={picker} type="file" accept="application/pdf,.pdf" className="sr-only" tabIndex={-1} aria-label="Replace resume"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              const problem = max === undefined ? "Resume upload is not available on this server." : validateResumeFile(f, max);
              setLocal(problem);
              if (!problem) onReplace(f);
            }} />
        </div>
      </div>
      {busy === "replace" && <p role="status" className="t-small mt-2 text-ink-3">Reading and summarising. This can take a few seconds.</p>}
      {shown && <p role="alert" className="t-small mt-2 text-bad">{shown}</p>}

      <div className={cn("mt-4 space-y-4 border-t border-line pt-4", busy === "replace" && "opacity-50")}>
        {s.headline && <p className="t-body text-ink">{s.headline}</p>}
        {education && <div><div className="t-label mb-1.5 text-ink-3">Education</div><p className="t-small text-ink-2">{education}</p></div>}
        <List title="Projects" items={s.projects.map((p) => `${p.name}: ${p.one_line}`)} />
        {s.skills.length > 0 && <div><div className="t-label mb-1.5 text-ink-3">Skills</div><p className="t-small text-ink-2">{s.skills.join(", ")}</p></div>}
        <List title="The interviewer will probe" items={s.probe_topics} />
      </div>
      <PrivacyLine />
    </div>
  );
}
