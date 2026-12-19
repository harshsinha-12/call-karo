"use client";
import { cn } from "./cn";

export function Toggle({ checked, onChange, label, disabled, describedBy }: {
  checked: boolean; onChange?: (v: boolean) => void; label: string; disabled?: boolean; describedBy?: string;
}) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} aria-describedby={describedBy} disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50", onChange ? "cursor-pointer" : "cursor-default",
        checked ? "bg-ink" : "bg-line-strong")}>
      <span className={cn("absolute left-0.5 top-0.5 size-4 rounded-full bg-white shadow-sm transition-transform", checked && "translate-x-4")} />
    </button>
  );
}

export function Checkbox({ checked, onChange, children, id, disabled }: {
  checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode; id: string; disabled?: boolean;
}) {
  return (
    <label htmlFor={id} className={cn("flex items-start gap-2.5", disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer")}>
      <input id={id} type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors",
        "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink",
        checked ? "border-ink bg-ink" : "border-line-strong bg-surface")}>
        {checked && <svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M2 5.2 4.1 7.2 8 3" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>}
      </span>
      <span className="t-small text-ink-2" style={{ fontSize: 12.5 }}>{children}</span>
    </label>
  );
}
