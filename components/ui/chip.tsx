import type { ReactNode } from "react";
import { cn } from "./cn";

export type Tone = "neutral" | "good" | "warn" | "bad" | "accent";
const tones: Record<Tone, { box: string; dot: string }> = {
  neutral: { box: "bg-sunken text-ink-2", dot: "bg-ink-3" },
  good: { box: "bg-good-soft text-good", dot: "bg-good" },
  warn: { box: "bg-warn-soft text-warn", dot: "bg-warn" },
  bad: { box: "bg-bad-soft text-bad", dot: "bg-bad" },
  accent: { box: "bg-accent-soft text-accent", dot: "bg-accent" },
};

export function Chip({ tone = "neutral", dot = true, children, className }: {
  tone?: Tone; dot?: boolean; children: ReactNode; className?: string;
}) {
  const t = tones[tone];
  return (
    <span className={cn("t-small-m inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1", t.box, className)}>
      {dot && <span className={cn("size-1.5 rounded-full", t.dot)} aria-hidden />}
      {children}
    </span>
  );
}

/** Marks anything that came from a test call. Dashed accent border keeps it distinct from live data. */
export function TestChip({ className }: { className?: string }) {
  return (
    <span className={cn("t-small-m inline-flex items-center rounded-full border border-dashed border-accent bg-accent-soft px-2.5 py-[3px] text-accent", className)}>
      Test
    </span>
  );
}
