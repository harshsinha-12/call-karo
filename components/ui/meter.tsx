import { cn } from "./cn";

/** Five-segment meter for 0-5 scores. */
export function Meter({ value, max = 5, label }: { value: number | null; max?: number; label: string }) {
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value ?? undefined}
      aria-valuetext={value === null ? "No score" : `${value} of ${max}`} className="flex gap-1">
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={cn("h-[3px] flex-1 rounded-full", value !== null && i < value ? "bg-ink" : "bg-line")} />
      ))}
    </div>
  );
}

/** Thin progress bar used for the priority column. */
export function MiniBar({ value, tone }: { value: number; tone?: "good" | "ink" | "muted" }) {
  const color = tone ?? (value >= 75 ? "good" : value >= 55 ? "ink" : "muted");
  return (
    <span className="block h-[3px] w-16 overflow-hidden rounded-full bg-line" aria-hidden>
      <span className={cn("block h-full rounded-full", color === "good" ? "bg-good" : color === "ink" ? "bg-ink-2" : "bg-ink-3")}
        style={{ width: `${Math.max(4, Math.min(100, value))}%` }} />
    </span>
  );
}
