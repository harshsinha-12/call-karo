"use client";
import { useId } from "react";
import { cn } from "./cn";

export function SegmentedControl<T extends string>({ value, onChange, options, label }: {
  value: T; onChange: (v: T) => void; label: string;
  options: { value: T; label: string; disabled?: boolean }[];
}) {
  const id = useId();
  function onKey(e: React.KeyboardEvent) {
    const enabled = options.filter((o) => !o.disabled);
    const i = enabled.findIndex((o) => o.value === value);
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      onChange(enabled[(i + (e.key === "ArrowRight" ? 1 : enabled.length - 1)) % enabled.length].value);
    }
  }
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={onKey} className="grid rounded-[10px] bg-sunken p-1"
      style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      {options.map((o) => (
        <button key={o.value} id={`${id}-${o.value}`} type="button" role="radio" aria-checked={value === o.value}
          tabIndex={value === o.value ? 0 : -1} disabled={o.disabled} onClick={() => onChange(o.value)}
          className={cn("t-body-m h-[34px] cursor-pointer rounded-lg transition-all disabled:cursor-not-allowed disabled:opacity-50",
            value === o.value ? "bg-surface text-ink shadow-[0_1px_2px_rgba(20,20,20,0.08),0_0_0_1px_var(--line)]" : "text-ink-3 hover:text-ink-2")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
